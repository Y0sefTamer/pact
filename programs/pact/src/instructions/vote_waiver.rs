use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, TransferChecked};

use crate::{
    errors::PactError,
    math,
    state::{Member, MemberStatus, Pact, PactStatus, WaiverRequest, WaiverVote, BPS},
};

/// Support-only, stake-weighted vote. Supporters add their weight; when the
/// quorum is reached the waiver runs in the same transaction: the member leaves
/// with principal + accrued yield, and the stayers absorb the cost because they
/// never receive the 70% a forfeit would have redistributed.
#[derive(Accounts)]
pub struct VoteWaiver<'info> {
    pub voter: Signer<'info>,

    #[account(mut)]
    pub fee_payer: Signer<'info>,

    #[account(
        mut,
        seeds = [b"pact", pact.creator.as_ref(), &pact.pact_id.to_le_bytes()],
        bump = pact.bump,
    )]
    pub pact: Box<Account<'info, Pact>>,

    /// The member asking for the waiver.
    #[account(
        mut,
        seeds = [b"member", pact.key().as_ref(), requester_member.owner.as_ref()],
        bump = requester_member.bump,
        has_one = pact,
    )]
    pub requester_member: Box<Account<'info, Member>>,

    #[account(
        mut,
        seeds = [b"waiver", requester_member.key().as_ref()],
        bump = waiver.bump,
        has_one = pact,
    )]
    pub waiver: Box<Account<'info, WaiverRequest>>,

    /// The voter's own membership.
    #[account(
        seeds = [b"member", pact.key().as_ref(), voter.key().as_ref()],
        bump = voter_member.bump,
        has_one = pact,
    )]
    pub voter_member: Box<Account<'info, Member>>,

    /// One vote per member per request: the PDA seed makes a second one impossible.
    #[account(
        init,
        payer = fee_payer,
        space = 8 + WaiverVote::INIT_SPACE,
        seeds = [b"vote", waiver.key().as_ref(), voter_member.key().as_ref()],
        bump,
    )]
    pub vote: Box<Account<'info, WaiverVote>>,

    #[account(
        mut,
        seeds = [b"vault", pact.key().as_ref()],
        bump = pact.vault_bump,
        token::mint = mint,
        token::authority = pact,
    )]
    pub vault: Box<Account<'info, TokenAccount>>,

    /// Must belong to the member asking for the waiver.
    #[account(
        mut,
        token::mint = mint,
        constraint = destination.owner == requester_member.owner @ PactError::Unauthorized,
    )]
    pub destination: Box<Account<'info, TokenAccount>>,

    #[account(address = pact.mint @ PactError::WrongMint)]
    pub mint: Account<'info, Mint>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

impl<'info> VoteWaiver<'info> {
    pub fn apply(&mut self, vote_bump: u8) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;

        require!(self.pact.status == PactStatus::Active, PactError::NotActive);
        require!(!self.waiver.executed, PactError::WaiverAlreadyExecuted);
        require!(now < self.waiver.expires_at, PactError::WaiverExpired);
        require!(
            self.waiver.member == self.requester_member.key(),
            PactError::Unauthorized
        );
        // The requester cannot vote for themselves.
        require!(
            self.voter_member.key() != self.waiver.member,
            PactError::Unauthorized
        );
        require!(
            self.voter_member.owner == self.voter.key(),
            PactError::Unauthorized
        );
        require!(
            self.voter_member.status == MemberStatus::Funded,
            PactError::MemberNotFunded
        );
        // The requester may have exited by forfeit since asking; paying a waiver
        // on top of that refund would pay them twice.
        require!(
            self.requester_member.status == MemberStatus::Funded,
            PactError::MemberNotFunded
        );

        let weight = self.voter_member.principal;
        self.vote.waiver = self.waiver.key();
        self.vote.voter = self.voter_member.key();
        self.vote.weight = weight;
        self.vote.bump = vote_bump;

        self.waiver.yes_weight = self
            .waiver
            .yes_weight
            .checked_add(weight)
            .ok_or(PactError::MathOverflow)?;

        if self.quorum_met()? {
            self.execute(now)?;
        }

        Ok(())
    }

    fn quorum_met(&self) -> Result<bool> {
        let yes = (self.waiver.yes_weight as u128)
            .checked_mul(BPS as u128)
            .ok_or(PactError::MathOverflow)?;
        let needed = (self.waiver.eligible_weight as u128)
            .checked_mul(self.pact.quorum_bps as u128)
            .ok_or(PactError::MathOverflow)?;
        Ok(yes >= needed)
    }

    fn execute(&mut self, now: i64) -> Result<()> {
        let principal = self.requester_member.principal;
        let owed = math::owed(principal, self.pact.yield_index, self.pact.bonus_index)
            .map_err(|_| PactError::MathOverflow)?;
        let payout = principal.checked_add(owed).ok_or(PactError::MathOverflow)?;
        require!(payout <= self.vault.amount, PactError::InsufficientVault);

        let creator = self.pact.creator;
        let pact_id = self.pact.pact_id.to_le_bytes();
        let bump = [self.pact.bump];
        let seeds: &[&[u8]] = &[b"pact", creator.as_ref(), &pact_id, &bump];
        let signer = &[seeds];

        let cpi = CpiContext::new_with_signer(
            self.token_program.to_account_info(),
            TransferChecked {
                from: self.vault.to_account_info(),
                mint: self.mint.to_account_info(),
                to: self.destination.to_account_info(),
                authority: self.pact.to_account_info(),
            },
            signer,
        );
        token::transfer_checked(cpi, payout, self.mint.decimals)?;

        self.requester_member.status = MemberStatus::Waived;
        self.requester_member.left_at = now;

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
        self.pact.waived_count = self
            .pact
            .waived_count
            .checked_add(1)
            .ok_or(PactError::MathOverflow)?;

        self.waiver.executed = true;

        Ok(())
    }
}
