use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

use crate::{
    errors::PactError,
    state::{Config, Pact, PactStatus, BPS},
};

#[derive(Accounts)]
#[instruction(pact_id: u64)]
pub struct CreatePact<'info> {
    /// The group's creator. Signs the pact into existence; pays nothing.
    pub creator: Signer<'info>,

    /// Pays rent and fees, so a relayer can create a pact for a member.
    #[account(mut)]
    pub fee_payer: Signer<'info>,

    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Account<'info, Config>,

    #[account(
        init,
        payer = fee_payer,
        space = 8 + Pact::INIT_SPACE,
        seeds = [b"pact", creator.key().as_ref(), &pact_id.to_le_bytes()],
        bump,
    )]
    pub pact: Account<'info, Pact>,

    #[account(
        init,
        payer = fee_payer,
        seeds = [b"vault", pact.key().as_ref()],
        bump,
        token::mint = mint,
        token::authority = pact,
    )]
    pub vault: Account<'info, TokenAccount>,

    #[account(
        init,
        payer = fee_payer,
        seeds = [b"reserve", pact.key().as_ref()],
        bump,
        token::mint = mint,
        token::authority = pact,
    )]
    pub reserve: Account<'info, TokenAccount>,

    #[account(address = config.mint @ PactError::WrongMint)]
    pub mint: Account<'info, Mint>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
    pub rent: Sysvar<'info, Rent>,
}

impl<'info> CreatePact<'info> {
    #[allow(clippy::too_many_arguments)]
    pub fn apply(
        &mut self,
        pact_id: u64,
        template: u8,
        start_ts: i64,
        term_end: i64,
        min_deposit: u64,
        min_members: u8,
        max_members: u8,
        yield_rate: u64,
        reserve_skim_bps: u16,
        quorum_bps: u16,
        completion_bps: u16,
        waiver_vote_secs: i64,
        max_waivers: u8,
    ) -> Result<()> {
        require!(term_end > start_ts, PactError::InvalidTerm);
        require!(
            (reserve_skim_bps as u64) <= BPS
                && (quorum_bps as u64) <= BPS
                && (completion_bps as u64) <= BPS,
            PactError::InvalidBps
        );
        require!(
            min_members >= 1 && max_members >= min_members && min_deposit > 0,
            PactError::InvalidMemberBounds
        );
        require!(waiver_vote_secs > 0, PactError::InvalidTerm);

        let pact = &mut self.pact;
        pact.creator = self.creator.key();
        pact.pact_id = pact_id;
        pact.mint = self.mint.key();
        pact.template = template;
        pact.start_ts = start_ts;
        pact.term_end = term_end;
        pact.last_accrual_ts = start_ts;
        pact.min_deposit = min_deposit;
        pact.min_members = min_members;
        pact.max_members = max_members;
        pact.yield_rate = yield_rate;
        pact.reserve_skim_bps = reserve_skim_bps;
        pact.quorum_bps = quorum_bps;
        pact.completion_bps = completion_bps;
        pact.waiver_vote_secs = waiver_vote_secs;
        pact.max_waivers = max_waivers;
        pact.status = PactStatus::Open;
        pact.member_count = 0;
        pact.funded_count = 0;
        pact.start_count = 0;
        pact.waived_count = 0;
        pact.total_weight = 0;
        pact.yield_index = 0;
        pact.bonus_index = 0;
        pact.completion_met = false;
        pact.completion_pool = 0;
        pact.completion_weight = 0;
        Ok(())
    }
}
