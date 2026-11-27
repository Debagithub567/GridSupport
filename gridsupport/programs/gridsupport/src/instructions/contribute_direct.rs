use crate::{
    constants::{
        canonical_season_address, APPROVED_MOCK_USDC_MINT, CONTRIBUTION_SEED, EXPENSE_SEED,
        MOCK_USDC_DECIMALS, RIDER_SEED,
    },
    errors::GridSupportError,
    events::DirectContribution,
    state::{Contribution, Expense, RiderProfile, Season},
};
use anchor_lang::prelude::*;
use anchor_spl::{
    associated_token::get_associated_token_address,
    token::{transfer_checked, Mint, Token, TokenAccount, TransferChecked},
};

#[derive(Accounts)]
#[instruction(amount: u64, nonce: u64)]
pub struct ContributeDirect<'info> {
    #[account(mut)]
    pub fan: Signer<'info>,
    #[account(
        seeds = [RIDER_SEED, rider_profile.rider.as_ref()],
        bump
    )]
    pub rider_profile: Account<'info, RiderProfile>,
    #[account(
        constraint = APPROVED_MOCK_USDC_MINT == Some(mock_usdc_mint.key()) @ GridSupportError::InvalidMockUsdcMint,
        constraint = mock_usdc_mint.decimals == MOCK_USDC_DECIMALS @ GridSupportError::InvalidMintDecimals,
        constraint = amount > 0 @ GridSupportError::InvalidContributionAmount
    )]
    pub mock_usdc_mint: Account<'info, Mint>,
    #[account(
        mut,
        constraint = fan_token_account.owner == fan.key() @ GridSupportError::InvalidTokenAccountOwner,
        constraint = fan_token_account.mint == mock_usdc_mint.key() @ GridSupportError::InvalidTokenAccountMint
    )]
    pub fan_token_account: Account<'info, TokenAccount>,
    #[account(
        mut,
        constraint = rider_token_account.key() != fan_token_account.key() @ GridSupportError::InvalidRecipientTokenAccount,
        constraint = rider_token_account.owner == rider_profile.rider @ GridSupportError::InvalidTokenAccountOwner,
        constraint = rider_token_account.mint == mock_usdc_mint.key() @ GridSupportError::InvalidTokenAccountMint,
        constraint = rider_token_account.key() == get_associated_token_address(&rider_profile.rider, &mock_usdc_mint.key()) @ GridSupportError::InvalidRecipientTokenAccount
    )]
    pub rider_token_account: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub season: Option<Account<'info, Season>>,
    pub expense: Option<Account<'info, Expense>>,
    #[account(
        init, payer = fan, space = Contribution::SPACE,
        seeds = [CONTRIBUTION_SEED, fan.key().as_ref(), &nonce.to_le_bytes()], bump
    )]
    pub contribution: Account<'info, Contribution>,
    pub system_program: Program<'info, System>,
}

pub fn handle(ctx: Context<ContributeDirect>, amount: u64, nonce: u64) -> Result<()> {
    let rider = ctx.accounts.rider_profile.rider;
    let expense = match (&ctx.accounts.season, &ctx.accounts.expense) {
        (Some(season), Some(expense)) => {
            require_keys_eq!(
                season.key(),
                canonical_season_address(&rider),
                GridSupportError::InvalidSeason
            );
            require_keys_eq!(season.rider, rider, GridSupportError::InvalidSeason);
            require_keys_eq!(
                expense.season,
                season.key(),
                GridSupportError::InvalidExpense
            );
            let expected = Pubkey::find_program_address(
                &[
                    EXPENSE_SEED,
                    season.key().as_ref(),
                    &expense.expense_id.to_le_bytes(),
                ],
                &crate::ID,
            )
            .0;
            require_keys_eq!(expense.key(), expected, GridSupportError::InvalidExpense);
            expense.key()
        }
        (None, None) => Pubkey::default(),
        _ => return err!(GridSupportError::InvalidExpense),
    };
    let transfer = TransferChecked {
        from: ctx.accounts.fan_token_account.to_account_info(),
        mint: ctx.accounts.mock_usdc_mint.to_account_info(),
        to: ctx.accounts.rider_token_account.to_account_info(),
        authority: ctx.accounts.fan.to_account_info(),
    };
    transfer_checked(
        CpiContext::new(ctx.accounts.token_program.key(), transfer),
        amount,
        ctx.accounts.mock_usdc_mint.decimals,
    )?;
    ctx.accounts.contribution.set_inner(Contribution {
        fan: ctx.accounts.fan.key(),
        rider,
        expense,
        mint: ctx.accounts.mock_usdc_mint.key(),
        source: ctx.accounts.fan_token_account.key(),
        recipient: ctx.accounts.rider_token_account.key(),
        amount,
        nonce,
        received_at: Clock::get()?.unix_timestamp,
        decimals: ctx.accounts.mock_usdc_mint.decimals,
        bump: ctx.bumps.contribution,
    });
    emit!(DirectContribution {
        fan: ctx.accounts.fan.key(),
        rider: ctx.accounts.rider_profile.rider,
        mint: ctx.accounts.mock_usdc_mint.key(),
        amount,
    });
    Ok(())
}
