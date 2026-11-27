use anchor_lang::prelude::*;

use crate::{
    errors::PactError,
    state::{Member, MemberStatus, Pact, PactStatus, WaiverRequest},
};

/// Ask for a hardship waiver. Nothing is paid here: the exit only happens once
/// peers vote it through. `reason` is a tag; free text stays off-chain.
#[derive(Accounts)]
#[instruction(reason: u8)]
pub struct RequestWaiver<'info> {
    pub member_owner: Signer<'info>,

    #[account(mut)]
    pub fee_payer: Signer<'info>,

    #[account(
        seeds = [b"pact", pact.creator.as_ref(), &pact.pact_id.to_le_bytes()],
        bump = pact.bump,
    )]
    pub pact: Account<'info, Pact>,

    #[account(
        seeds = [b"member", pact.key().as_ref(), member.owner.as_ref()],
        bump = member.bump,
        has_one = pact,
    )]
    pub member: Account<'info, Member>,

    /// One request per member, forever: the PDA seed makes a repeat impossible.
    #[account(
        init,
        payer = fee_payer,
        space = 8 + WaiverRequest::INIT_SPACE,
        seeds = [b"waiver", member.key().as_ref()],
        bump,
    )]
    pub waiver: Box<Account<'info, WaiverRequest>>,

    pub system_program: Program<'info, System>,
}

impl<'info> RequestWaiver<'info> {
    pub fn apply(&mut self, reason: u8, waiver_bump: u8) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;

        require!(self.pact.status == PactStatus::Active, PactError::NotActive);
        require!(
            self.member.status == MemberStatus::Funded,
            PactError::MemberNotFunded
        );
        require!(now < self.pact.term_end, PactError::TermEnded);
        require!(
            self.pact.waived_count < self.pact.max_waivers,
            PactError::TooManyWaivers
        );
        require!(
            self.member.owner == self.member_owner.key(),
            PactError::Unauthorized
        );

        // Only funded peers may vote, and the requester is excluded. With no
        // peers left there is nobody to ask, so a waiver is not the way out.
        let eligible_weight = self
            .pact
            .total_weight
            .checked_sub(self.member.principal)
            .ok_or(PactError::MathOverflow)?;
        require!(eligible_weight > 0, PactError::NoEligibleVoters);

        let waiver = &mut self.waiver;
        waiver.pact = self.pact.key();
        waiver.member = self.member.key();
        waiver.owner = self.member.owner;
        waiver.reason = reason;
        waiver.created_at = now;
        waiver.expires_at = now
            .checked_add(self.pact.waiver_vote_secs)
            .ok_or(PactError::MathOverflow)?;
        waiver.eligible_weight = eligible_weight;
        waiver.yes_weight = 0;
        waiver.executed = false;
        waiver.bump = waiver_bump;

        Ok(())
    }
}
