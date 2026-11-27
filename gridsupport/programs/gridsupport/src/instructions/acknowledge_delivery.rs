use crate::{
    constants::{EXPENSE_SEED, RIDER_SEED, SEASON_SEED, SPONSORSHIP_SEED},
    errors::GridSupportError,
    state::{Delivery, Expense, RiderProfile, Season, Sponsorship},
};
use anchor_lang::prelude::*;

#[derive(Accounts)]
pub struct AcknowledgeDelivery<'info> {
    #[account(mut)]
    pub rider: Signer<'info>,
    #[account(seeds = [RIDER_SEED, rider.key().as_ref()], bump,
        constraint = rider_profile.rider == rider.key() @ GridSupportError::UnauthorizedRider)]
    pub rider_profile: Account<'info, RiderProfile>,
    #[account(seeds = [SEASON_SEED, rider_profile.key().as_ref()], bump,
        constraint = season.rider == rider.key() @ GridSupportError::InvalidSeason)]
    pub season: Account<'info, Season>,
    #[account(seeds = [EXPENSE_SEED, season.key().as_ref(), &expense.expense_id.to_le_bytes()], bump,
        constraint = expense.season == season.key() @ GridSupportError::InvalidExpense)]
    pub expense: Account<'info, Expense>,
    #[account(seeds = [SPONSORSHIP_SEED, expense.key().as_ref(), &sponsorship.sponsorship_id.to_le_bytes()], bump,
        constraint = sponsorship.expense == expense.key() @ GridSupportError::InvalidExpense)]
    pub sponsorship: Account<'info, Sponsorship>,
    #[account(init, payer = rider, space = Delivery::SPACE,
        seeds = [b"delivery", sponsorship.key().as_ref()], bump)]
    pub delivery: Account<'info, Delivery>,
    pub system_program: Program<'info, System>,
}

pub(crate) fn handle(ctx: Context<AcknowledgeDelivery>) -> Result<()> {
    let received_at = Clock::get()?.unix_timestamp;
    ctx.accounts.delivery.set_inner(Delivery {
        sponsorship: ctx.accounts.sponsorship.key(),
        rider: ctx.accounts.rider.key(),
        received_at,
        bump: ctx.bumps.delivery,
    });
    emit!(DeliveryAcknowledged {
        sponsorship: ctx.accounts.sponsorship.key(),
        rider: ctx.accounts.rider.key(),
        received_at
    });
    Ok(())
}

#[event]
pub struct DeliveryAcknowledged {
    pub sponsorship: Pubkey,
    pub rider: Pubkey,
    pub received_at: i64,
}
