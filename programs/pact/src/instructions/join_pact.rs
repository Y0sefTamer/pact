use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

use crate::{
    errors::PactError,
    state::{Config, Member, MemberStatus, Pact, PactStatus},
};

/// A member joins the open pact and gets a program-owned inbox token account.
/// Funding is a separate plain transfer plus `reconcile_deposit`, so joining
/// never touches money.
#[derive(Accounts)]
pub struct JoinPact<'info> {
    pub member_owner: Signer<'info>,

    #[account(mut)]
    pub fee_payer: Signer<'info>,

    #[account(
        mut,
        seeds = [b"pact", pact.creator.as_ref(), &pact.pact_id.to_le_bytes()],
        bump = pact.bump,
        has_one = mint @ PactError::WrongMint,
    )]
    pub pact: Account<'info, Pact>,

    #[account(
        init,
        payer = fee_payer,
        space = 8 + Member::INIT_SPACE,
        seeds = [b"member", pact.key().as_ref(), member_owner.key().as_ref()],
        bump,
    )]
    pub member: Account<'info, Member>,

    #[account(
        init,
        payer = fee_payer,
        seeds = [b"inbox", member.key().as_ref()],
        bump,
        token::mint = mint,
        token::authority = pact,
    )]
    pub inbox: Account<'info, TokenAccount>,

    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Account<'info, Config>,

    #[account(address = config.mint @ PactError::WrongMint)]
    pub mint: Account<'info, Mint>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
    pub rent: Sysvar<'info, Rent>,
}

impl<'info> JoinPact<'info> {
    pub fn apply(&mut self) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;

        require!(self.pact.status == PactStatus::Open, PactError::PactNotOpen);
        require!(now < self.pact.start_ts, PactError::JoinWindowClosed);
        require!(
            self.pact.member_count < self.pact.max_members,
            PactError::PactFull
        );

        let member = &mut self.member;
        member.pact = self.pact.key();
        member.owner = self.member_owner.key();
        member.principal = 0;
        member.status = MemberStatus::Joined;
        member.joined_at = now;
        member.left_at = 0;

        self.pact.member_count = self
            .pact
            .member_count
            .checked_add(1)
            .ok_or(PactError::MathOverflow)?;

        Ok(())
    }
}
