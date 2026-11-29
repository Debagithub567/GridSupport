<div align="center">

# 🏁 GridSupport

### Talent should decide who gets to race. Not just money.

Micro-sponsorship for grassroots motorsport. Every expense can be shared publicly, backed by fans in gsUSDC or by shopkeepers in kind, and recorded on Solana.

![Solana](https://img.shields.io/badge/Solana-Devnet-9945FF?logo=solana&logoColor=white)
![Anchor](https://img.shields.io/badge/Anchor-Rust-orange?logo=rust&logoColor=white)
![React](https://img.shields.io/badge/React-TypeScript-61DAFB?logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-Frontend-646CFF?logo=vite&logoColor=white)
![Wallet](https://img.shields.io/badge/Wallet-Phantom-AB9FF2)

[**🌐 Live Demo**](https://gridsupport-frontend.vercel.app/) · [**🔗 Smart Contract on Solana Devnet**](https://explorer.solana.com/address/H98fSKptEE9rVR11K75GY5xdUkDk8bEGYsyjuosX9wVQ?cluster=devnet)

</div>

---

## 📌 Table of Contents

- [The Problem](#-the-problem)
- [The Solution](#-the-solution)
- [What's New: Dev3 Solana Bootcamp Hackathon](#-whats-new-dev3-solana-bootcamp-hackathon)
- [How It Works](#-how-it-works)
- [Architecture](#-architecture)
- [Implementation Status](#-implementation-status)
- [Tech Stack](#-tech-stack)
- [Getting Started](#-getting-started)
- [Scope and Limitations](#-scope-and-limitations)
- [Roadmap](#-roadmap)
- [Why I'm Building This](#-why-im-building-this)

---

## 🚧 The Problem

A talented rider can put in years of practice, improve lap after lap, and still struggle to reach the next race weekend. Tyres, fuel, travel, accommodation, and repairs all cost money. For riders without major backing, these everyday expenses can be the difference between staying on the grid and walking away.

Traditional sponsorship depends on connections, visibility, and the ability to land a large sponsor. Riders who are still building their careers rarely have any of these.

## 💡 The Solution

GridSupport breaks a rider's racing budget into **clear, individual expenses** that nearby businesses and fans can discover and back.

> *What if a local business or fan could help with just one part of a rider's next race?*

- A **tyre shop** sponsors the tyres in kind, and the rider confirms when they arrive.
- A **local business** contributes toward accommodation.
- A **fan** pays a small amount in gsUSDC toward a specific expense and earns a supporter badge.
- Anyone can open a **public link** to a single expense and see exactly what is still needed, no wallet required.

Every verified commitment, payment, and delivery is recorded on Solana. The goal is not to replace major sponsors. It is to open another path for riders who are still building their careers.

---

## 🆕 What's New: Dev3 Solana Bootcamp Hackathon

Four features were added during the Dev3 Solana Bootcamp hackathon (November 27–29, 2026):

### 1. 🔗 Public Expense Sharing
- Every racing expense has its own shareable public link.
- Anyone can view the rider's details, expense estimate, amount covered, and remaining amount **without connecting a wallet**.
- Share by copying the link, the native share sheet, or WhatsApp.
- Progress shown on the page is read live from on-chain data.

### 2. 💸 Real Fan Payments (gsUSDC)
- Fans make actual SPL-token payments in **gsUSDC** on Solana Devnet.
- Each payment is tied to a specific rider and expense.
- Every payment creates a persistent on-chain **contribution receipt**.
- The UI confirms a payment only after the transaction is confirmed **and** the receipt is verified.

### 3. 📦 Equipment Sponsorship Fulfilment
- Shopkeepers sponsor specific expenses through in-kind contributions such as tyres or equipment.
- The rider **acknowledges delivery** when the item arrives, and the acknowledgement is recorded on-chain.
- A sponsorship commitment is never treated as completed fulfilment until the rider acknowledges it.

### 4. 🏅 Automatic Supporter Badges
- Supporters are recognised for **completed** contributions.
- A confirmed fan payment qualifies automatically.
- A physical sponsorship qualifies only after the rider acknowledges delivery.
- Badges separate completed support from simple commitments.

---

## 🔄 How It Works

| Role | What they do |
| --- | --- |
| 🏍️ **Rider** | Connects Phantom, registers a profile and racing season, and lists expenses such as tyres, fuel, and accommodation. Shares each expense through a public link. Acknowledges delivery when sponsored equipment arrives. The Expense Dashboard shows the required amount, verified coverage, and what remains. |
| 🏪 **Shopkeeper** | Discovers a registered rider, selects an expense, and makes an in-kind sponsorship commitment signed with Phantom. Once the rider acknowledges delivery, the sponsorship counts as fulfilled and earns a badge. |
| ❤️ **Fan** | Opens a rider's expense (often from a shared link), pays in gsUSDC toward it, and receives an on-chain contribution receipt and a supporter badge after confirmation. |
| 👀 **Public Visitor** | Opens a shared expense link and sees live progress from chain without connecting a wallet. |
| 🎉 **Community Effect** | When the whole community backs a rider, expenses fill up and the rider races without the stress of funding. The finale animation is illustrative only. |

## 🏗️ Architecture

```mermaid
flowchart LR
    W[Phantom Wallet]

    V[Public Visitor - no wallet]
    R[Rider]
    S[Shopkeeper]
    F[Fan]

    PE[Public Expense Page]
    DB[Rider Expense Dashboard]
    BG[Supporter Badges]

    P[(GridSupport Program - Solana Devnet)]
    TK[gsUSDC SPL token]
    RC[Contribution Receipts]
    DA[Delivery Acknowledgements]
    X[Solana Explorer]

    W -.signs.-> R
    W -.signs.-> S
    W -.signs.-> F

    R -->|register profile, season, expenses| P
    R -->|acknowledge delivery| DA
    S -->|sponsor_expense in-kind| P
    F -->|pay gsUSDC| TK
    TK --> RC

    DA --> P
    RC --> P

    V --> PE
    PE -->|read live progress| P
    P -->|verified coverage| DB
    P -->|completed contributions| BG
    P -->|transaction signature| X
```

**How the pieces fit**

- **Verify before success:** the frontend marks a sponsorship or payment as successful only after the transaction is confirmed **and** the updated state (coverage or receipt) is read back from chain.
- **Public reads:** shared expense pages read on-chain data directly, so no wallet is needed to view them.
- **Fulfilment is separate from commitment:** an in-kind sponsorship is only counted as fulfilled after the rider's on-chain delivery acknowledgement.
- **Badges follow completion:** fan payments qualify on confirmed receipt, and physical sponsorships qualify after delivery acknowledgement.
- Verified on-chain data is kept strictly separate from illustrative storytelling.

---

## ✅ Implementation Status

| Feature | Status |
| --- | :---: |
| Phantom wallet connection and Devnet integration | ✅ |
| On-chain rider registration and season creation | ✅ |
| Expense creation and verified expense tracking | ✅ |
| Rider discovery for supporters | ✅ |
| Shopkeeper in-kind sponsorships via `sponsor_expense` | ✅ |
| Transaction confirmation and Solana Explorer links | ✅ |
| Rider dashboard with verified and remaining amounts | ✅ |
| Public shareable expense pages (copy, native share, WhatsApp) | ✅ |
| Real fan payments in gsUSDC with on-chain contribution receipts | ✅ |
| Equipment delivery acknowledgement by the rider (on-chain) | ✅ |
| Automatic supporter badges | ✅ |
| Community Effect animation and victory video | ✅ (off-chain, illustrative) |
| Distinct on-chain Shopkeeper and Fan roles | 🔜 |
| Sponsor verification and dispute handling | 🔜 |

## 🛠️ Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | React, TypeScript, Vite |
| Smart contracts | Rust, Anchor |
| Blockchain | Solana Devnet |
| Payments | gsUSDC (SPL token, Devnet) |
| Wallet | Phantom |
| RPC | Chainstack Devnet endpoint |
| Hosting | Vercel |

## 🔗 Deployed Program

| | |
| --- | --- |
| **Network** | Solana Devnet |
| **Program ID** | `H98fSKptEE9rVR11K75GY5xdUkDk8bEGYsyjuosX9wVQ` |
| **Explorer** | [View GridSupport Smart Contract on Solana Devnet](https://explorer.solana.com/address/H98fSKptEE9rVR11K75GY5xdUkDk8bEGYsyjuosX9wVQ?cluster=devnet) |
| **Live app** | [gridsupport-frontend.vercel.app](https://gridsupport-frontend.vercel.app/) |

---

## 🚀 Getting Started

### Prerequisites

- Node.js 18+ and npm
- [Phantom wallet](https://phantom.app/) set to **Devnet**
- Devnet SOL for transaction fees
- Devnet gsUSDC to test fan payments

### Run locally

```bash
git clone https://github.com/Debagithub567/GridFund.git
cd GridFund/gridsupport/frontend
npm install
```

Create your local environment file using `frontend/.env.example` as a reference. Keep RPC credentials in local env files and never commit them.

```bash
npm run dev
```

Open the URL printed by Vite (typically `http://localhost:5173`), connect Phantom on Devnet, and explore the Rider, Shopkeeper, and Fan workspaces. Public expense links work without a wallet.

> **Note:** Registration, sponsorship, payment, and acknowledgement actions require wallet approval and Devnet connectivity. The frontend uses an already-deployed program, so you do **not** need to redeploy the smart contract to run it.

---

## ⚖️ Scope and Limitations

GridSupport is a working Devnet demonstration of expense sponsorship, token contributions, and delivery acknowledgement. It is not a production sponsorship marketplace.

- Fan payments use **gsUSDC on Devnet**, a test token with no real-world value.
- Shopkeeper and Fan flows are separated in the interface, but the program does not yet enforce distinct on-chain roles for them.
- Delivery acknowledgement is made by the rider. Independent verification of delivery is not yet implemented.
- The Community Effect finale is illustrative. It creates no transactions and is not evidence that a rider's expenses have been funded.
- Real-world fulfilment, sponsor verification, and production-grade identity and dispute handling need additional work before real deployment.

## 🗺️ Roadmap

- [x] Public expense sharing
- [x] Token-based fan contributions with on-chain receipts
- [x] On-chain delivery acknowledgement for in-kind sponsorships
- [x] Automatic supporter badges
- [ ] Distinct on-chain roles for Shopkeepers and Fans
- [ ] Sponsor verification and independent fulfilment checks
- [ ] Identity and dispute handling
- [ ] Mainnet readiness review

## ❤️ Why I'm Building This

Motorsport is full of people willing to put in the work who don't have equal access to the resources needed to keep competing. I wanted to explore whether software could make support more practical: smaller commitments, clearer needs, and a record everyone involved can inspect.

GridSupport is a first step. It is intentionally focused on the moment a rider needs help getting to the next race, not on pretending to solve the economics of motorsport overnight.

---

<div align="center">

**Built for riders who deserve a shot at the starting grid.** 🏁

</div>
