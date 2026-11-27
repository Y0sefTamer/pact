use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, TransferChecked};

use crate::{
    errors::PactError,
    math,
    state::{Member, MemberStatus, Pact, PactStatus, BPS, SCALE, STAYER_SHARE_BPS},
};

/// Leave a pact. Before the start this is a plain refund of principal. During
/// the term only the accrued yield is forfeited: 70% stays with the remaining
/// members through the bonus index, 30% goes to the reserve. If nobody is left,
/// the whole forfeit goes to the reserve. Principal is never penalized.
#[derive(Accounts)]
pub struct EarlyExit<'info> {
    pub member_owner: Signer<'info>,

    #[account(mut)]
    pub fee_payer: Signer<'info>,

    #[account(
        mut,
        seeds = [b"pact", pact.creator.as_ref(), &pact.pact_id.to_le_bytes()],
        bump = pact.bump,
    )]
    pub pact: Box<Account<'info, Pact>>,

    #[account(
        mut,
        seeds = [b"member", pact.key().as_ref(), member.owner.as_ref()],
        bump = member.bump,
        has_one = pact,
    )]
    pub member: Box<Account<'info, Member>>,

    #[account(
        mut,
        seeds = [b"vault", pact.key().as_ref()],
        bump = pact.vault_bump,
        token::mint = mint,
        token::authority = pact,
    )]
    pub vault: Box<Account<'info, TokenAccount>>,

    #[account(
        mut,
        seeds = [b"reserve", pact.key().as_ref()],
        bump = pact.reserve_bump,
        token::mint = mint,
        token::authority = pact,
    )]
    pub reserve: Box<Account<'info, TokenAccount>>,

    /// Must belong to the exiting member.
    #[account(
        mut,
        token::mint = mint,
        constraint = destination.owner == member.owner @ PactError::Unauthorized,
    )]
    pub destination: Box<Account<'info, TokenAccount>>,

    #[account(address = pact.mint @ PactError::WrongMint)]
    pub mint: Account<'info, Mint>,

    pub token_program: Program<'info, Token>,
}

impl<'info> EarlyExit<'info> {
    pub fn apply(&mut self) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        require!(
            matches!(
                self.member.status,
                MemberStatus::Joined | MemberStatus::Funded
            ),
            PactError::MemberNotActive
        );
        require!(
            self.member.owner == self.member_owner.key(),
            PactError::Unauthorized
        );
        require!(
            self.pact.status != PactStatus::Matured,
            PactError::NotActive
        );

        let principal = self.member.principal;
        let was_funded = self.member.status == MemberStatus::Funded;
        let mut reserve_cut = 0u64;

        match self.pact.status {
            PactStatus::Open => {
                // Past start_ts the free-refund window is closed even when the
                // permissionless start has not run yet.
                require!(now < self.pact.start_ts, PactError::JoinWindowClosed);
            }
            PactStatus::Active => {
                require!(now < self.pact.term_end, PactError::TermEnded);

                let owed = math::owed(principal, self.pact.yield_index, self.pact.bonus_index)
                    .map_err(|_| PactError::MathOverflow)?;

                let stayers_cut = u64::try_from(
                    (owed as u128)
                        .checked_mul(STAYER_SHARE_BPS as u128)
                        .ok_or(PactError::MathOverflow)?
                        / (BPS as u128),
                )
                .map_err(|_| PactError::MathOverflow)?;
                reserve_cut = owed.saturating_sub(stayers_cut);

                let remaining_weight = self.pact.total_weight.saturating_sub(principal);
                if remaining_weight > 0 {
                    let delta = (stayers_cut as u128)
                        .checked_mul(SCALE)
                        .ok_or(PactError::MathOverflow)?
                        / (remaining_weight as u128);
                    self.pact.bonus_index = self
                        .pact
                        .bonus_index
                        .checked_add(delta)
                        .ok_or(PactError::MathOverflow)?;
                } else {
                    // No stayers left to redistribute to: the reserve takes it all.
                    reserve_cut = owed;
                }
            }
            PactStatus::Matured => unreachable!("guarded above"),
        }

        let creator = self.pact.creator;
        let pact_id = self.pact.pact_id.to_le_bytes();
        let bump = [self.pact.bump];
        let seeds: &[&[u8]] = &[b"pact", creator.as_ref(), &pact_id, &bump];
        let signer = &[seeds];

        if principal > 0 {
            self.pay(self.destination.to_account_info(), principal, signer)?;
        }
        if reserve_cut > 0 {
            self.pay(self.reserve.to_account_info(), reserve_cut, signer)?;
        }

        // Only funded weight was ever added to total_weight.
        if was_funded {
            self.pact.total_weight = self
                .pact
                .total_weight
                .checked_sub(principal)
                .ok_or(PactError::MathOverflow)?;
            self.pact.funded_count = self
                .pact
                .funded_count
                .checked_sub(1)
                .ok_or(PactError::MathOverflow)?;
        }

        self.member.status = MemberStatus::Exited;
        self.member.left_at = now;

        Ok(())
    }

    #[inline(never)]
    fn pay(&self, to: AccountInfo<'info>, amount: u64, signer: &[&[&[u8]]]) -> Result<()> {
        let cpi = CpiContext::new_with_signer(
            self.token_program.to_account_info(),
            TransferChecked {
                from: self.vault.to_account_info(),
                mint: self.mint.to_account_info(),
                to,
                authority: self.pact.to_account_info(),
            },
            signer,
        );
        token::transfer_checked(cpi, amount, self.mint.decimals)
    }
}
