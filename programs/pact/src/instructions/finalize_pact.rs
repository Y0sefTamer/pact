use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, TokenAccount};

use crate::{
    errors::PactError,
    state::{Pact, PactStatus, BPS},
};

/// Permissionless. At maturity: records whether the 80%-style completion
/// threshold was met and snapshots the reserve as the completion pool.
#[derive(Accounts)]
pub struct FinalizePact<'info> {
    #[account(
        mut,
        seeds = [b"pact", pact.creator.as_ref(), &pact.pact_id.to_le_bytes()],
        bump = pact.bump,
    )]
    pub pact: Account<'info, Pact>,

    #[account(
        seeds = [b"reserve", pact.key().as_ref()],
        bump = pact.reserve_bump,
        token::mint = pact.mint,
        token::authority = pact,
    )]
    pub reserve: Account<'info, TokenAccount>,

    pub mint: Account<'info, Mint>,
}

impl<'info> FinalizePact<'info> {
    pub fn apply(&mut self) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        require!(self.pact.status == PactStatus::Active, PactError::NotActive);
        require!(now >= self.pact.term_end, PactError::TermNotOver);

        let completed = self.pact.funded_count as u64 + self.pact.waived_count as u64;
        let start = self.pact.start_count as u64;
        self.pact.completion_met = start > 0
            && completed.checked_mul(BPS).ok_or(PactError::MathOverflow)?
                >= start
                    .checked_mul(self.pact.completion_bps as u64)
                    .ok_or(PactError::MathOverflow)?;

        self.pact.status = PactStatus::Matured;
        if self.pact.completion_met {
            self.pact.completion_pool = self.reserve.amount;
            self.pact.completion_weight = self.pact.total_weight;
        }

        Ok(())
    }
}
