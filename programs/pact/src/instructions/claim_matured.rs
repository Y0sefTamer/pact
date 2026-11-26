use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, TransferChecked};

use crate::{
    errors::PactError,
    math,
    state::{Member, MemberStatus, Pact, PactStatus},
};

/// Permissionless. Pays a matured member principal + interest + bonus (+ their
/// share of the completion pool) into a token account they own. The member never
/// has to sign, so a crank can settle everyone.
#[derive(Accounts)]
pub struct ClaimMatured<'info> {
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

    /// Must belong to the member being paid.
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

impl<'info> ClaimMatured<'info> {
    pub fn apply(&mut self) -> Result<()> {
        require!(
            self.pact.status == PactStatus::Matured,
            PactError::NotMatured
        );
        require!(
            self.member.status == MemberStatus::Funded,
            PactError::MemberNotFunded
        );
        let owed = math::owed(
            self.member.principal,
            self.pact.yield_index,
            self.pact.bonus_index,
        )
        .map_err(|_| PactError::MathOverflow)?;
        let from_vault = self
            .member
            .principal
            .checked_add(owed)
            .ok_or(PactError::MathOverflow)?;
        require!(
            from_vault <= self.vault.amount,
            PactError::InsufficientVault
        );
        let completion_share = if self.pact.completion_met && self.pact.completion_weight > 0 {
            u64::try_from(
                (self.pact.completion_pool as u128)
                    .checked_mul(self.member.principal as u128)
                    .ok_or(PactError::MathOverflow)?
                    / (self.pact.completion_weight as u128),
            )
            .map_err(|_| PactError::MathOverflow)?
        } else {
            0
        };
        let completion_share = completion_share.min(self.reserve.amount);
        let creator = self.pact.creator;
        let pact_id = self.pact.pact_id.to_le_bytes();
        let bump = [self.pact.bump];
        let seeds: &[&[u8]] = &[b"pact", creator.as_ref(), &pact_id, &bump];
        let signer = &[seeds];
        if from_vault > 0 {
            self.pay_from(self.vault.to_account_info(), from_vault, signer)?;
        }
        if completion_share > 0 {
            self.pay_from(self.reserve.to_account_info(), completion_share, signer)?;
        }
        self.member.status = MemberStatus::Claimed;
        self.member.left_at = Clock::get()?.unix_timestamp;

        Ok(())
    }

    #[inline(never)]
    fn pay_from(&self, source: AccountInfo<'info>, amount: u64, signer: &[&[&[u8]]]) -> Result<()> {
        let cpi = CpiContext::new_with_signer(
            self.token_program.to_account_info(),
            TransferChecked {
                from: source,
                mint: self.mint.to_account_info(),
                to: self.destination.to_account_info(),
                authority: self.pact.to_account_info(),
            },
            signer,
        );
        token::transfer_checked(cpi, amount, self.mint.decimals)?;
        Ok(())
    }
}
