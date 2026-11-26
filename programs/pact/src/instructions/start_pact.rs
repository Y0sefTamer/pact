use anchor_lang::prelude::*;

use crate::{
    errors::PactError,
    state::{Pact, PactStatus},
};

/// Permissionless. Flips an Open pact to Active once the join window closed and
/// enough members funded.
#[derive(Accounts)]
pub struct StartPact<'info> {
    #[account(
        mut,
        seeds = [b"pact", pact.creator.as_ref(), &pact.pact_id.to_le_bytes()],
        bump = pact.bump,
    )]
    pub pact: Account<'info, Pact>,
}

impl<'info> StartPact<'info> {
    pub fn apply(&mut self) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        require!(self.pact.status == PactStatus::Open, PactError::PactNotOpen);
        require!(now >= self.pact.start_ts, PactError::JoinWindowOpen);
        require!(
            self.pact.funded_count >= self.pact.min_members,
            PactError::NotEnoughMembers
        );

        self.pact.status = PactStatus::Active;
        self.pact.start_count = self.pact.funded_count;
        // Yield starts now, not retroactively if the crank was late.
        self.pact.last_accrual_ts = self.pact.start_ts.max(now);
        Ok(())
    }
}
