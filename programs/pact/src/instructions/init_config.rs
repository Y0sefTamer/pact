use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

use crate::state::Config;

/// One-time program setup: the mint every pact uses, and the PDA-owned yield
/// source that pays interest. The yield source is funded later by a plain
/// transfer, so this instruction never moves tokens itself.
#[derive(Accounts)]
pub struct InitConfig<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,

    #[account(
        init,
        payer = authority,
        space = 8 + Config::INIT_SPACE,
        seeds = [b"config"],
        bump,
    )]
    pub config: Account<'info, Config>,

    pub mint: Account<'info, Mint>,

    #[account(
        init,
        payer = authority,
        seeds = [b"yield_src"],
        bump,
        token::mint = mint,
        token::authority = config,
    )]
    pub yield_src: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
    pub rent: Sysvar<'info, Rent>,
}

impl<'info> InitConfig<'info> {
    pub fn apply(&mut self) -> Result<()> {
        let config = &mut self.config;
        config.authority = self.authority.key();
        config.mint = self.mint.key();
        config.yield_src = self.yield_src.key();
        Ok(())
    }
}
