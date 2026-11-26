use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, TransferChecked};

use crate::{
    errors::PactError,
    state::{Member, MemberStatus, Pact, PactStatus},
};

/// Permissionless. Moves a member's whole inbox balance into the vault and
/// credits that member. Because each inbox is unique to a member PDA, nobody can
/// credit somebody else's deposit.
#[derive(Accounts)]
pub struct ReconcileDeposit<'info> {
    #[account(
        mut,
        seeds = [b"pact", pact.creator.as_ref(), &pact.pact_id.to_le_bytes()],
        bump = pact.bump,
    )]
    pub pact: Account<'info, Pact>,

    #[account(
        mut,
        seeds = [b"member", pact.key().as_ref(), member.owner.as_ref()],
        bump = member.bump,
        has_one = pact,
    )]
    pub member: Account<'info, Member>,

    #[account(
        mut,
        seeds = [b"inbox", member.key().as_ref()],
        bump = member.inbox_bump,
        token::mint = mint,
        token::authority = pact,
    )]
    pub inbox: Account<'info, TokenAccount>,

    #[account(
        mut,
        seeds = [b"vault", pact.key().as_ref()],
        bump = pact.vault_bump,
        token::mint = mint,
        token::authority = pact,
    )]
    pub vault: Account<'info, TokenAccount>,

    #[account(address = pact.mint @ PactError::WrongMint)]
    pub mint: Account<'info, Mint>,

    pub token_program: Program<'info, Token>,
}

impl<'info> ReconcileDeposit<'info> {
    pub fn apply(&mut self) -> Result<()> {
        require!(self.pact.status == PactStatus::Open, PactError::PactNotOpen);
        require!(
            matches!(
                self.member.status,
                MemberStatus::Joined | MemberStatus::Funded
            ),
            PactError::MemberNotActive
        );

        let amount = self.inbox.amount;
        if amount == 0 {
            return Ok(());
        }

        let creator = self.pact.creator;
        let pact_id = self.pact.pact_id.to_le_bytes();
        let bump = [self.pact.bump];
        let seeds: &[&[u8]] = &[b"pact", creator.as_ref(), &pact_id, &bump];
        let signer = &[seeds];

        let cpi = CpiContext::new_with_signer(
            self.token_program.to_account_info(),
            TransferChecked {
                from: self.inbox.to_account_info(),
                mint: self.mint.to_account_info(),
                to: self.vault.to_account_info(),
                authority: self.pact.to_account_info(),
            },
            signer,
        );
        token::transfer_checked(cpi, amount, self.mint.decimals)?;

        let was_funded = self.member.status == MemberStatus::Funded;
        self.member.principal = self
            .member
            .principal
            .checked_add(amount)
            .ok_or(PactError::MathOverflow)?;

        if !was_funded && self.member.principal >= self.pact.min_deposit {
            self.member.status = MemberStatus::Funded;
            self.pact.funded_count = self
                .pact
                .funded_count
                .checked_add(1)
                .ok_or(PactError::MathOverflow)?;
            // Credit the full principal: earlier sub-minimum deposits were not
            // counted in total_weight yet.
            self.pact.total_weight = self
                .pact
                .total_weight
                .checked_add(self.member.principal)
                .ok_or(PactError::MathOverflow)?;
        } else if was_funded {
            self.pact.total_weight = self
                .pact
                .total_weight
                .checked_add(amount)
                .ok_or(PactError::MathOverflow)?;
        }

        Ok(())
    }
}
