//! Batch 3 Done Criteria: early exit and the forfeit split.
//!
//! Setup for every test unless stated otherwise: a 3-member, 90-second pact at
//! 0.1%/s with a 10% reserve skim, 10 USDC per member
//! (`CreatePactParams::default()`, `start_ts = BASE_TS + 10`).
//!
//! Per-second, per-member interest is 10_000 base units (10 USDC * 0.1%),
//! so `owed(m, t) = 10_000 * t` for t seconds after the start.

mod common;

use common::*;
use solana_sdk::signature::{Keypair, Signer};
use spl_token::instruction::transfer;

const PRINCIPAL: u64 = 10 * USDC;
const START: i64 = BASE_TS + 10;
const TERM: i64 = START + 90;

/// Open → funded, still before `start_ts`.
fn open_pact(h: &mut Harness) -> (Pubkey, Vec<Keypair>) {
    h.init_config();
    h.fund_yield_src(500 * USDC);
    let pact = h.create_pact(Default::default());
    let members = h.join_and_fund(pact, 3, PRINCIPAL);
    (pact, members)
}

/// Same, but also past the start with the first accrual already run.
fn active_pact(h: &mut Harness) -> (Pubkey, Vec<Keypair>) {
    let (pact, members) = open_pact(h);
    h.warp(START);
    h.start_pact(pact);
    (pact, members)
}

#[test]
fn refund_before_start_returns_exact_principal() {
    let mut h = Harness::new();
    let (pact, members) = open_pact(&mut h);

    let vault_before = h.token_balance(vault_pda(&pact));
    assert_eq!(vault_before, 3 * PRINCIPAL);

    let payouts = h.payout_accounts(&members);
    h.early_exit(pact, &members[0], payouts[0]);

    // Exactly the principal, not a unit more or less.
    assert_eq!(h.token_balance(payouts[0]), PRINCIPAL);
    assert_eq!(h.token_balance(vault_pda(&pact)), 2 * PRINCIPAL);
    assert_eq!(
        h.token_balance(reserve_pda(&pact)),
        0,
        "an Open-phase refund takes nothing out of the reserve"
    );

    let member = h.member_state(member_pda(&pact, &members[0].pubkey()));
    assert_eq!(member.status, pact::state::MemberStatus::Exited);
    assert_eq!(member.left_at, BASE_TS, "left_at is the exit timestamp");

    let pact_state = h.pact_state(pact);
    assert_eq!(
        pact_state.funded_count, 2,
        "the exit no longer counts as funded"
    );
    assert_eq!(pact_state.total_weight, 2 * PRINCIPAL);
    assert_eq!(
        pact_state.yield_index, 0,
        "no yield accrued before the start"
    );

    h.assert_solvency(pact, 3 * PRINCIPAL, 500 * USDC, &[PRINCIPAL]);
}

#[test]
fn active_exit_returns_exactly_principal_and_splits_the_forfeit() {
    let mut h = Harness::new();
    let (pact, members) = active_pact(&mut h);

    // 30 seconds of yield: 3 members * 10_000 * 30 = 900_000 gross.
    h.warp(START + 30);
    h.accrue(pact);
    assert_eq!(h.pact_state(pact).yield_index, 27_000_000_000);

    let reserve_before = h.token_balance(reserve_pda(&pact));
    assert_eq!(
        reserve_before, 90_000,
        "10% skim of a 900_000 gross accrual"
    );

    let payouts = h.payout_accounts(&members);
    h.early_exit(pact, &members[0], payouts[0]);

    // The exiter keeps every dollar of principal and loses only interest.
    assert_eq!(h.token_balance(payouts[0]), PRINCIPAL);

    // owed = 10_000 * 30 = 270_000 → 70% stays, 30% to the reserve.
    let stayed = 189_000u64;
    let to_reserve = 270_000 - stayed;
    assert_eq!(to_reserve, 81_000);
    assert_eq!(
        h.token_balance(reserve_pda(&pact)),
        reserve_before + to_reserve,
        "the reserve takes exactly 30% of the forfeited yield"
    );

    // The 70% is spread over the two stayers' weight (20 USDC).
    let state = h.pact_state(pact);
    assert_eq!(
        state.bonus_index,
        (stayed as u128) * 1_000_000_000_000 / (2 * PRINCIPAL) as u128
    );
    assert_eq!(state.bonus_index, 9_450_000_000);
    assert_eq!(state.total_weight, 2 * PRINCIPAL);
    assert_eq!(state.funded_count, 2);

    // Dust: what the stayers will actually receive, versus the 70% intended.
    // Redistribution floors per member, so at most one unit per stayer is lost.
    let per_stayer = (PRINCIPAL as u128) * state.bonus_index / 1_000_000_000_000;
    let distributed = per_stayer * 2;
    let dust = stayed as i128 - distributed as i128;
    assert!(
        (0..2).contains(&dust),
        "bonus dust {dust} must be <= member count (2)"
    );

    h.assert_solvency(pact, 3 * PRINCIPAL, 500 * USDC, &[PRINCIPAL]);
}

#[test]
fn full_scenario_forfeit_then_maturity_drains_vault_to_zero() {
    let mut h = Harness::new();
    let (pact, members) = active_pact(&mut h);

    let payouts = h.payout_accounts(&members);

    // Halfway: accrue, one member leaves.
    h.warp(START + 30);
    h.accrue(pact);
    h.early_exit(pact, &members[0], payouts[0]);
    assert_eq!(h.token_balance(payouts[0]), PRINCIPAL);

    // To maturity: accrue the remaining 60 seconds on the 20 USDC left.
    h.warp(TERM);
    h.accrue(pact);
    h.finalize(pact);

    let state = h.pact_state(pact);
    // 2 of 3 completed, below the 80% threshold, so no completion bonus.
    assert!(!state.completion_met);
    assert_eq!(state.yield_index, 81_000_000_000);

    // Each stayer: 90s of interest (810_000) + half the forfeited 70% (94_500).
    let expected = PRINCIPAL + 810_000 + 94_500;
    let mut paid = vec![PRINCIPAL];
    for (member, destination) in members[1..].iter().zip(&payouts[1..]) {
        h.claim(pact, member, *destination);
        assert_eq!(h.token_balance(*destination), expected);
        paid.push(expected);
    }

    assert_eq!(
        h.token_balance(vault_pda(&pact)),
        0,
        "the vault drains exactly: no dust left behind"
    );
    // Skims (10% of 900_000 and of 1_200_000) plus the 30% forfeit.
    assert_eq!(
        h.token_balance(reserve_pda(&pact)),
        90_000 + 120_000 + 81_000
    );

    h.assert_solvency(pact, 3 * PRINCIPAL, 500 * USDC, &paid);
}

#[test]
fn last_member_exit_sends_the_whole_forfeit_to_the_reserve() {
    let mut h = Harness::new();
    h.init_config();
    h.fund_yield_src(500 * USDC);
    let pact = h.create_pact(Default::default());
    let members = h.join_and_fund(pact, 2, PRINCIPAL);

    h.warp(START);
    h.start_pact(pact);
    h.warp(START + 30);
    h.accrue(pact);

    let payouts = h.payout_accounts(&members);

    // First exit: a stayer remains, so 70% stays in the vault.
    h.early_exit(pact, &members[0], payouts[0]);
    let reserve_after_first = h.token_balance(reserve_pda(&pact));
    // 2 members for 30s: gross 600_000, skim 60_000, owed each 270_000.
    assert_eq!(
        reserve_after_first,
        60_000 + 81_000,
        "skim + 30% of 270_000"
    );

    // Second (last) exit: nobody left, so 100% of the forfeit goes to the reserve.
    h.early_exit(pact, &members[1], payouts[1]);
    assert_eq!(h.token_balance(payouts[1]), PRINCIPAL, "principal intact");

    // Own interest 270_000 + the 70% of the first forfeit (189_000) it had inherited.
    let second_owed = 270_000u64 + 189_000;
    assert_eq!(
        h.token_balance(reserve_pda(&pact)),
        reserve_after_first + second_owed,
        "with no stayers the whole forfeit ({second_owed}) goes to the reserve"
    );

    let state = h.pact_state(pact);
    assert_eq!(state.total_weight, 0);
    assert_eq!(state.funded_count, 0);
    assert_eq!(
        h.token_balance(vault_pda(&pact)),
        0,
        "vault empty once everyone left"
    );

    h.assert_solvency(pact, 2 * PRINCIPAL, 500 * USDC, &[PRINCIPAL, PRINCIPAL]);
}

#[test]
fn sybil_pair_loses_thirty_percent_per_cycle() {
    // 3 members: A and B are the colluding pair, C is honest.
    let mut h = Harness::new();
    let (pact, members) = active_pact(&mut h);
    let payouts = h.payout_accounts(&members);

    // Cycle 1 — A exits at +30s.
    h.warp(START + 30);
    h.accrue(pact);
    let reserve_after_skim = h.token_balance(reserve_pda(&pact));
    h.early_exit(pact, &members[0], payouts[0]);
    // Owed = gross minus the 10% skim: 3 members * 10_000/s * 30s * 0.9 / 3.
    let cycle1_forfeit = 270_000u64;
    let cycle1_to_reserve = h.token_balance(reserve_pda(&pact)) - reserve_after_skim;
    assert_eq!(
        cycle1_to_reserve,
        cycle1_forfeit * 3 / 10,
        "30% of the first forfeit is burned into the reserve"
    );

    // Cycle 2 — B exits at +60s, after another 30 seconds of accrual.
    h.warp(START + 60);
    h.accrue(pact);
    let reserve_before_cycle2 = h.token_balance(reserve_pda(&pact));
    h.early_exit(pact, &members[1], payouts[1]);

    // B owed 540_000 of interest + 94_500 of A's redistributed bonus.
    let cycle2_owed = 540_000u64 + 94_500;
    let cycle2_to_reserve = h.token_balance(reserve_pda(&pact)) - reserve_before_cycle2;
    assert_eq!(
        cycle2_to_reserve,
        cycle2_owed * 3 / 10,
        "30% of the second forfeit is burned too: cycling never pays"
    );
    assert_eq!(cycle2_to_reserve, 190_350);

    // Both sybils got their principal back and nothing else.
    assert_eq!(h.token_balance(payouts[0]), PRINCIPAL);
    assert_eq!(h.token_balance(payouts[1]), PRINCIPAL);

    // The honest stayer's bonus is exactly 70% of what was taken, never more:
    // its own 70% half of A's forfeit plus 70% of B's owed.
    let state = h.pact_state(pact);
    let honest_bonus = (PRINCIPAL as u128) * state.bonus_index / 1_000_000_000_000;
    assert_eq!(honest_bonus, 94_500 + 444_150);
    assert!(
        honest_bonus <= (cycle1_forfeit as u128 * 7 / 10) + (cycle2_owed as u128 * 7 / 10),
        "the bonus index can never pay out more than the 70% it was given"
    );

    // To maturity the honest member collects principal + full interest + bonus.
    h.warp(TERM);
    h.accrue(pact);
    h.finalize(pact);
    h.claim(pact, &members[2], payouts[2]);
    assert_eq!(h.token_balance(payouts[2]), PRINCIPAL + 810_000 + 538_650);
    assert_eq!(h.token_balance(vault_pda(&pact)), 0);

    h.assert_solvency(
        pact,
        3 * PRINCIPAL,
        500 * USDC,
        &[PRINCIPAL, PRINCIPAL, PRINCIPAL + 810_000 + 538_650],
    );
}

#[test]
fn double_exit_fails() {
    let mut h = Harness::new();
    let (pact, members) = active_pact(&mut h);
    let payouts = h.payout_accounts(&members);

    h.warp(START + 30);
    h.accrue(pact);
    h.early_exit(pact, &members[0], payouts[0]);

    // Fresh blockhash so this is not rejected as a duplicate transaction.
    h.expire_blockhash();
    let ix = h.early_exit_ix(pact, &members[0], payouts[0]);
    let fee_payer = h.payer.insecure_clone();
    let failed = h.send_err(&[ix], &[&members[0], &fee_payer]);
    let logs = failed.meta.logs.join("\n");
    assert!(
        logs.contains("MemberNotActive"),
        "second exit should be rejected, got: {logs}"
    );
    assert_eq!(
        h.token_balance(payouts[0]),
        PRINCIPAL,
        "the failed retry paid nothing extra"
    );
}

#[test]
fn exit_is_rejected_for_a_non_owner_and_after_maturity() {
    let mut h = Harness::new();
    let (pact, members) = active_pact(&mut h);
    let payouts = h.payout_accounts(&members);

    h.warp(START + 30);
    h.accrue(pact);

    // Someone else's key cannot drain member 0's position.
    let intruder = Keypair::new();
    h.svm.airdrop(&intruder.pubkey(), 10_000_000_000).unwrap();
    let mut ix = h.early_exit_ix(pact, &members[0], payouts[0]);
    ix.accounts[0].pubkey = intruder.pubkey(); // member_owner
    let fee_payer = h.payer.insecure_clone();
    h.expire_blockhash();
    let failed = h.send_err(&[ix], &[&intruder, &fee_payer]);
    let logs = failed.meta.logs.join("\n");
    assert!(
        logs.contains("Unauthorized"),
        "a non-owner must not exit somebody else's position, got: {logs}"
    );

    // Once matured, an early exit is no longer the way out; claim is.
    h.warp(TERM);
    h.accrue(pact);
    h.finalize(pact);
    h.expire_blockhash();
    let ix = h.early_exit_ix(pact, &members[0], payouts[0]);
    let failed = h.send_err(&[ix], &[&members[0], &fee_payer]);
    let logs = failed.meta.logs.join("\n");
    assert!(
        logs.contains("NotActive") || logs.contains("TermEnded"),
        "post-maturity exit must be rejected, got: {logs}"
    );
}

#[test]
fn open_phase_refund_is_closed_once_the_start_time_passes() {
    let mut h = Harness::new();
    let (pact, members) = open_pact(&mut h);
    let payouts = h.payout_accounts(&members);

    // start_pact has not run yet, but the free-refund window is over.
    h.warp(START);
    h.expire_blockhash();
    let ix = h.early_exit_ix(pact, &members[0], payouts[0]);
    let fee_payer = h.payer.insecure_clone();
    let failed = h.send_err(&[ix], &[&members[0], &fee_payer]);
    let logs = failed.meta.logs.join("\n");
    assert!(
        logs.contains("JoinWindowClosed"),
        "a late Open-phase exit must not be a free refund, got: {logs}"
    );
}

#[test]
fn a_deposit_into_the_exited_members_inbox_cannot_be_reclaimed() {
    let mut h = Harness::new();
    let (pact, members) = active_pact(&mut h);
    let payouts = h.payout_accounts(&members);

    h.warp(START + 30);
    h.accrue(pact);
    h.early_exit(pact, &members[0], payouts[0]);
    assert_eq!(h.token_balance(payouts[0]), PRINCIPAL);

    // A stray transfer lands in the now-dead inbox (the UI blocks this).
    let inbox = inbox_pda(&member_pda(&pact, &members[0].pubkey()));
    let ix = transfer(
        &spl_token::ID,
        &h.payer_token,
        &inbox,
        &h.payer.pubkey(),
        &[],
        USDC,
    )
    .unwrap();
    let fee_payer = h.payer.insecure_clone();
    h.send(&[ix], &[&fee_payer]);

    // The inbox still receives it, but the exited member cannot be credited.
    assert_eq!(h.token_balance(inbox), USDC);
    assert_eq!(
        h.member_state(member_pda(&pact, &members[0].pubkey()))
            .principal,
        PRINCIPAL,
        "an exited member never regains weight"
    );
}
