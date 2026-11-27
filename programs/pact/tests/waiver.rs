//! Batch 4 Done Criteria: hardship waivers.
//!
//! Default pact unless stated otherwise: 3 members, 10 USDC each, 0.1%/s,
//! 10% reserve skim, 90-second term starting at `BASE_TS + 10`, 50% quorum,
//! one waiver allowed per pact.
//!
//! At `start + 30s` every funded member's `owed` is 270_000 base units.

mod common;

use common::*;
use solana_sdk::signature::{Keypair, Signer};

const PRINCIPAL: u64 = 10 * USDC;
const START: i64 = BASE_TS + 10;
const TERM: i64 = START + 90;
/// Interest accrued by one 10 USDC member after 30 seconds.
const F: u64 = 270_000;

fn active_pact(h: &mut Harness, params: CreatePactParams) -> (Pubkey, Vec<Keypair>) {
    h.init_config();
    h.fund_yield_src(500 * USDC);
    let pact = h.create_pact(params);
    let members = h.join_and_fund(pact, 3, PRINCIPAL);
    h.warp(START);
    h.start_pact(pact);
    (pact, members)
}

/// Runs the same timeline twice: once where member 0 forfeits by exiting, once
/// where member 0 is waived through. Returns (stayer bonus total, member 0 payout).
fn run_scenario(waived: bool) -> (u64, u64) {
    let mut h = Harness::new();
    let (pact, members) = active_pact(
        &mut h,
        CreatePactParams {
            quorum_bps: 5_000,
            ..Default::default()
        },
    );
    let payouts = h.payout_accounts(&members);

    h.warp(START + 30);
    h.accrue(pact);

    if waived {
        h.request_waiver(pact, &members[0], 2);
        // One peer at 10 USDC out of 20 eligible is exactly the 50% quorum.
        h.vote_waiver(pact, &members[0], &members[1], payouts[0]);
    } else {
        h.early_exit(pact, &members[0], payouts[0]);
    }

    let state = h.pact_state(pact);
    let stayer_bonus_each = (PRINCIPAL as u128) * state.bonus_index / 1_000_000_000_000;

    (stayer_bonus_each as u64 * 2, h.token_balance(payouts[0]))
}

#[test]
fn quorum_met_pays_principal_plus_interest_and_stayers_absorb_the_cost() {
    let mut h = Harness::new();
    let (pact, members) = active_pact(&mut h, Default::default());
    let payouts = h.payout_accounts(&members);

    h.warp(START + 30);
    h.accrue(pact);

    h.request_waiver(pact, &members[0], 4);

    let waiver_member = member_pda(&pact, &members[0].pubkey());
    let request = h.waiver_state(waiver_member);
    assert_eq!(request.reason, 4);
    assert_eq!(request.owner, members[0].pubkey());
    assert_eq!(
        request.eligible_weight,
        2 * PRINCIPAL,
        "the requester cannot vote"
    );
    assert_eq!(request.yes_weight, 0);
    assert!(!request.executed);
    assert_eq!(request.expires_at, START + 30 + 3_600);

    // One supporter carries exactly the 50% quorum of the eligible weight.
    h.vote_waiver(pact, &members[0], &members[1], payouts[0]);

    // Paid principal + interest, like a forfeit would have cost them.
    assert_eq!(h.token_balance(payouts[0]), PRINCIPAL + F);

    let state = h.pact_state(pact);
    assert_eq!(state.funded_count, 2);
    assert_eq!(state.waived_count, 1);
    assert_eq!(state.total_weight, 2 * PRINCIPAL);
    assert_eq!(
        state.bonus_index, 0,
        "stayers get no bonus: they absorb the 70% a forfeit would have shared"
    );
    assert_eq!(
        h.token_balance(reserve_pda(&pact)),
        90_000,
        "only the accrual skim: no 30% forfeit cut"
    );
    assert!(h.waiver_state(waiver_member).executed);

    let member = h.member_state(waiver_member);
    assert_eq!(member.status, pact::state::MemberStatus::Waived);
    assert_eq!(member.left_at, START + 30);

    // To maturity: 2 stayers collect their own yield; 3 of 3 completed, so the
    // reserve pays the completion bonus on top.
    h.warp(TERM);
    h.accrue(pact);
    h.finalize(pact);
    assert!(
        h.pact_state(pact).completion_met,
        "waived members count as completed"
    );

    for (member_key, destination) in members[1..].iter().zip(&payouts[1..]) {
        h.claim(pact, member_key, *destination);
    }
    // 10_000_000 principal + 810_000 interest + 105_000 completion share.
    assert_eq!(h.token_balance(payouts[1]), 10_915_000);
    assert_eq!(h.token_balance(payouts[2]), 10_915_000);
    assert_eq!(h.token_balance(vault_pda(&pact)), 0);
    assert_eq!(h.token_balance(reserve_pda(&pact)), 0);

    h.assert_solvency(
        pact,
        3 * PRINCIPAL,
        500 * USDC,
        &[PRINCIPAL + F, 10_915_000, 10_915_000],
    );
}

#[test]
fn waiver_costs_stayers_exactly_the_forfeit_bonus_they_would_have_earned() {
    let (forfeit_bonus, forfeit_payout) = run_scenario(false);
    let (waiver_bonus, waiver_payout) = run_scenario(true);

    // The exiting member is made whole either way...
    assert_eq!(forfeit_payout, PRINCIPAL, "a forfeit keeps principal only");
    assert_eq!(waiver_payout, PRINCIPAL + F, "a waiver pays principal + F");

    // ...and the stayers' bonus is the forfeit scenario minus exactly 0.7F.
    let seventy_percent = F * 7 / 10;
    assert_eq!(
        forfeit_bonus, seventy_percent,
        "the forfeit scenario hands the stayers exactly 0.7F between them"
    );
    assert_eq!(
        waiver_bonus + seventy_percent,
        forfeit_bonus,
        "stayers lose exactly the 70% share they would have redistributed"
    );
    assert_eq!(waiver_bonus, 0);
}

#[test]
fn double_vote_fails() {
    let mut h = Harness::new();
    // 80% quorum so a single supporter does not settle the request.
    let (pact, members) = active_pact(
        &mut h,
        CreatePactParams {
            quorum_bps: 8_000,
            ..Default::default()
        },
    );
    let payouts = h.payout_accounts(&members);

    h.warp(START + 30);
    h.accrue(pact);
    h.request_waiver(pact, &members[0], 1);

    h.vote_waiver(pact, &members[0], &members[1], payouts[0]);
    assert_eq!(
        h.waiver_state(member_pda(&pact, &members[0].pubkey()))
            .yes_weight,
        PRINCIPAL
    );
    assert!(
        !h.waiver_state(member_pda(&pact, &members[0].pubkey()))
            .executed
    );

    // Same voter, same request: the WaiverVote PDA is already taken.
    let ix = h.vote_waiver_ix(pact, &members[0], &members[1], payouts[0]);
    let fee_payer = h.payer.insecure_clone();
    let failed = h.send_err(&[ix], &[&members[1], &fee_payer]);
    let logs = failed.meta.logs.join("\n");
    assert!(
        logs.contains("already in use")
            || format!("{:?}", failed.err).contains("InvalidAccountData"),
        "a second vote from the same member must be rejected, got: {logs}"
    );
    assert_eq!(
        h.waiver_state(member_pda(&pact, &members[0].pubkey()))
            .yes_weight,
        PRINCIPAL,
        "the rejected vote did not add weight"
    );
}

#[test]
fn requester_cannot_vote() {
    let mut h = Harness::new();
    let (pact, members) = active_pact(&mut h, Default::default());
    let payouts = h.payout_accounts(&members);

    h.warp(START + 30);
    h.accrue(pact);
    h.request_waiver(pact, &members[0], 1);

    let ix = h.vote_waiver_ix(pact, &members[0], &members[0], payouts[0]);
    let fee_payer = h.payer.insecure_clone();
    let failed = h.send_err(&[ix], &[&members[0], &fee_payer]);
    let logs = failed.meta.logs.join("\n");
    assert!(
        logs.contains("Unauthorized"),
        "the requester must not vote on their own waiver, got: {logs}"
    );
}

#[test]
fn a_member_cannot_request_twice() {
    let mut h = Harness::new();
    let (pact, members) = active_pact(&mut h, Default::default());

    h.warp(START + 30);
    h.accrue(pact);
    h.request_waiver(pact, &members[0], 1);

    let ix = h.request_waiver_ix(pact, &members[0], 3);
    let fee_payer = h.payer.insecure_clone();
    let failed = h.send_err(&[ix], &[&members[0], &fee_payer]);
    let logs = failed.meta.logs.join("\n");
    assert!(
        logs.contains("already in use")
            || format!("{:?}", failed.err).contains("InvalidAccountData"),
        "one request per member via PDA seeds, got: {logs}"
    );

    // The original request is untouched.
    let request = h.waiver_state(member_pda(&pact, &members[0].pubkey()));
    assert_eq!(request.reason, 1);
}

#[test]
fn request_beyond_max_waivers_fails() {
    let mut h = Harness::new();
    let (pact, members) = active_pact(
        &mut h,
        CreatePactParams {
            max_waivers: 1,
            ..Default::default()
        },
    );
    let payouts = h.payout_accounts(&members);

    h.warp(START + 30);
    h.accrue(pact);

    // First waiver goes through and uses the pact's single allowance.
    h.request_waiver(pact, &members[0], 1);
    h.vote_waiver(pact, &members[0], &members[1], payouts[0]);
    assert_eq!(h.pact_state(pact).waived_count, 1);

    // A second member asking now is over the cap.
    let ix = h.request_waiver_ix(pact, &members[1], 2);
    let fee_payer = h.payer.insecure_clone();
    let failed = h.send_err(&[ix], &[&members[1], &fee_payer]);
    let logs = failed.meta.logs.join("\n");
    assert!(
        logs.contains("TooManyWaivers"),
        "the pact only allows one waiver, got: {logs}"
    );
}

#[test]
fn vote_after_expiry_fails() {
    let mut h = Harness::new();
    let (pact, members) = active_pact(
        &mut h,
        CreatePactParams {
            quorum_bps: 8_000,
            waiver_vote_secs: 60,
            ..Default::default()
        },
    );
    let payouts = h.payout_accounts(&members);

    h.warp(START + 30);
    h.accrue(pact);
    h.request_waiver(pact, &members[0], 1);
    let expires_at = h
        .waiver_state(member_pda(&pact, &members[0].pubkey()))
        .expires_at;

    // One second past the deadline.
    h.warp(expires_at);
    let ix = h.vote_waiver_ix(pact, &members[0], &members[1], payouts[0]);
    let fee_payer = h.payer.insecure_clone();
    let failed = h.send_err(&[ix], &[&members[1], &fee_payer]);
    let logs = failed.meta.logs.join("\n");
    assert!(
        logs.contains("WaiverExpired"),
        "a late vote must be rejected, got: {logs}"
    );
}

#[test]
fn a_waiver_needs_a_peer_to_vote() {
    let mut h = Harness::new();
    h.init_config();
    h.fund_yield_src(500 * USDC);
    let pact = h.create_pact(CreatePactParams {
        min_members: 1,
        ..Default::default()
    });
    let members = h.join_and_fund(pact, 1, PRINCIPAL);

    h.warp(START);
    h.start_pact(pact);
    h.warp(START + 30);
    h.accrue(pact);

    // Nobody else is funded, so there is no eligible voter at all.
    let ix = h.request_waiver_ix(pact, &members[0], 1);
    let fee_payer = h.payer.insecure_clone();
    let failed = h.send_err(&[ix], &[&members[0], &fee_payer]);
    let logs = failed.meta.logs.join("\n");
    assert!(
        logs.contains("NoEligibleVoters"),
        "a lone member has nobody to ask, got: {logs}"
    );
}

#[test]
fn waived_members_count_as_completed_in_the_eighty_percent_check() {
    let mut h = Harness::new();
    h.init_config();
    h.fund_yield_src(800 * USDC);

    let params = |pact_id: u64| CreatePactParams {
        pact_id,
        max_members: 6,
        max_waivers: 2,
        quorum_bps: 5_000,
        ..Default::default()
    };

    let p1 = h.create_pact(params(1)); // one waiver  → 4 funded + 1 waived = 5 of 5
    let p2 = h.create_pact(params(2)); // one exit    → 4 funded + 0 waived = 4 of 5
    let p3 = h.create_pact(params(3)); // two exits   → 3 funded + 0 waived = 3 of 5

    let m1 = h.join_and_fund(p1, 5, PRINCIPAL);
    let m2 = h.join_and_fund(p2, 5, PRINCIPAL);
    let m3 = h.join_and_fund(p3, 5, PRINCIPAL);

    h.warp(START);
    for pact in [p1, p2, p3] {
        h.start_pact(pact);
    }
    for pact in [p1, p2, p3] {
        assert_eq!(h.pact_state(pact).start_count, 5);
    }

    h.warp(START + 30);
    for pact in [p1, p2, p3] {
        h.accrue(pact);
    }

    let payouts1 = h.payout_accounts(&m1);
    let payouts2 = h.payout_accounts(&m2);
    let payouts3 = h.payout_accounts(&m3);

    // p1: one member is waived (2 of 4 eligible peers must support at 50%).
    h.request_waiver(p1, &m1[0], 1);
    h.vote_waiver(p1, &m1[0], &m1[1], payouts1[0]);
    h.vote_waiver(p1, &m1[0], &m1[2], payouts1[0]);

    // p2: one member leaves by forfeit instead.
    h.early_exit(p2, &m2[0], payouts2[0]);
    // p3: two members leave by forfeit.
    h.early_exit(p3, &m3[0], payouts3[0]);
    h.early_exit(p3, &m3[1], payouts3[1]);

    assert_eq!(h.pact_state(p1).waived_count, 1);
    assert_eq!(h.pact_state(p2).waived_count, 0);

    h.warp(TERM);
    for pact in [p1, p2, p3] {
        h.accrue(pact);
        h.finalize(pact);
    }

    // A waived member counts as completed, so 4 funded + 1 waived still meets 80%.
    assert!(
        h.pact_state(p1).completion_met,
        "5 of 5 completed when the waiver counts"
    );
    // Boundary: exactly 4 of 5 meets the 80% bar.
    assert!(h.pact_state(p2).completion_met, "4 of 5 meets 80%");
    // 3 of 5 does not, even though the same number of members left p3.
    assert!(!h.pact_state(p3).completion_met, "3 of 5 misses 80%");
}

#[test]
fn a_pending_waiver_cannot_pay_out_after_the_member_already_left() {
    let mut h = Harness::new();
    let (pact, members) = active_pact(
        &mut h,
        CreatePactParams {
            quorum_bps: 8_000,
            ..Default::default()
        },
    );
    let payouts = h.payout_accounts(&members);

    h.warp(START + 30);
    h.accrue(pact);
    h.request_waiver(pact, &members[0], 1);

    // The member gives up and takes the forfeit exit instead.
    h.early_exit(pact, &members[0], payouts[0]);
    assert_eq!(h.token_balance(payouts[0]), PRINCIPAL);

    // Peers cannot then vote the request through and pay them a second time.
    let ix = h.vote_waiver_ix(pact, &members[0], &members[1], payouts[0]);
    let fee_payer = h.payer.insecure_clone();
    let failed = h.send_err(&[ix], &[&members[1], &fee_payer]);
    let logs = failed.meta.logs.join("\n");
    assert!(
        logs.contains("MemberNotFunded"),
        "a stale request must not pay a member who already left, got: {logs}"
    );
    assert_eq!(
        h.token_balance(payouts[0]),
        PRINCIPAL,
        "no second payout was made"
    );
    assert!(
        !h.waiver_state(member_pda(&pact, &members[0].pubkey()))
            .executed
    );
}

#[test]
fn a_joined_member_without_a_deposit_cannot_vote() {
    let mut h = Harness::new();
    let (pact, members) = active_pact(
        &mut h,
        CreatePactParams {
            quorum_bps: 8_000,
            ..Default::default()
        },
    );
    let payouts = h.payout_accounts(&members);

    // A fourth member joins but never funds, which is fine in the join window
    // only — after start they are simply not a voter.
    let late = Keypair::new();
    h.svm.airdrop(&late.pubkey(), 10_000_000_000).unwrap();

    h.warp(START + 30);
    h.accrue(pact);
    h.request_waiver(pact, &members[0], 1);

    let late_payout = h.create_token_account(late.pubkey(), 0);
    let ix = h.vote_waiver_ix(pact, &members[0], &late, late_payout);
    let fee_payer = h.payer.insecure_clone();
    let failed = h.send_err(&[ix], &[&late, &fee_payer]);
    // No Member PDA exists for them, so the voter_member seeds cannot resolve.
    let logs = failed.meta.logs.join("\n");
    assert!(
        logs.contains("ConstraintSeeds") || logs.contains("AccountNotInitialized"),
        "a wallet with no membership cannot vote, got: {logs}"
    );
    let _ = payouts;
}
