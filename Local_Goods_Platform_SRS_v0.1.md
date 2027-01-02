> **SiMBBiZ — LOCAL GOODS DISCOVERY & VENDOR COMMERCE PLATFORM  |  REQUIREMENTS BASELINE**

**SOFTWARE REQUIREMENTS<br>SPECIFICATION**

**SiMBBiZ — Local Goods Discovery & Vendor Commerce Platform**

*Full-system product and engineering baseline*

<br>

| **Document control** | **Value** |
| --- | --- |
| **Document ID** | **SRS-LGDC-001** |
| **Version** | **0.2 – Synchronised with the SiMBBiZ Monetization Plan and the decisions implemented to 2 January 2027** |
| **Status** | **Working baseline for stakeholder review** |
| **Initial market** | **Cameroon; expansion-ready design** |
| **Product scope** | **Physical goods only** |
| **Prepared on** | **11 December 2026 (v0.1); updated 2 January 2027 (v0.2)** |
| **Approval status** | **Not yet baselined / approved** |

This document captures the product decisions agreed to date.<br>Open decisions are explicitly marked for confirmation.<br>Version 0.2 adopts the SiMBBiZ Monetization Plan as the leading document (DEC-0064).

<div style="page-break-after: always;"></div>

# Document Control

| **Version** | **Date** | **Authoring status** | **Summary** |
| --- | --- | --- | --- |
| **0.1** | **11 Dec 2026** | **Initial draft** | **Consolidates product scope, business rules, requirements, user stories, logical data model, architecture, quality attributes and release plan.** |
| **0.2.4** | **2 Jan 2027** | **Update** | **Product owner (DEC-0068): the trial gives 10 product spaces, the Monetization Plan's Starter value, not 50; boosted items are labelled "Sponsored" everywhere they appear (FR-BILL-011). Migration 0032.** |
| **0.2.3** | **2 Jan 2027** | **Update** | **Trial and paid store plans built with Fapshi payments (DEC-0067): 30-day trial with 50 products, Growth and Business weekly or monthly, lapse hides the store, extra spaces, vendor-bought boosts, reel limits. §7.10 statuses, FR-BILL-009 superseded in part, OD-026, OD-027 and OD-030 resolved.** |
| **0.2.2** | **2 Jan 2027** | **Update** | **Boosts built (DEC-0066): FR-DISC-016 updated, FR-DISC-017 added, the Boost entity and FR-BILL-011 annotated.** |
| **0.2.1** | **2 Jan 2027** | **Update** | **Discovery pipeline (DEC-0065): FR-DISC-013 to FR-DISC-016, the `USER_VIEWED_REEL` event and the ReelView entity.** |
| **0.2** | **2 Jan 2027** | **Update** | **Adopts the SiMBBiZ Monetization Plan (22 Dec 2026) as the leading document (DEC-0064): plans, add-ons, weekly payment, the lapse rule and the 2027 scenarios (§2, §3, §5, §6, §7.10, §13, §18, §20). Records what was decided and built after v0.1 (DEC-0016 to DEC-0063): product name, languages, technology, hosting, the admin portal, sign-in and recovery channels, account messaging, media, moderation tools and the real-data rules. The plan's prices and limits are Proposed (to test).** |

## Approval and review

| **Role** | **Responsibility** | **Status** |
| --- | --- | --- |
| **Product owner / founder** | **Owns product decisions, scope and prioritization.** | **Approval pending** |
| **Business stakeholder / pilot vendors** | **Validate business workflows and pilot usefulness.** | **Feedback pending** |
| **Technical lead / architect** | **Validate architecture, data model, security and feasibility.** | **Review pending** |
| **QA / test lead** | **Validate testability, acceptance criteria and test coverage.** | **Review pending** |

## How to read this specification

“Shall” denotes a mandatory requirement. “Should” denotes a recommended requirement that may be deferred with an explicit decision. “May” denotes an optional capability. MVP / Pilot identifies the minimum implementation needed to validate the core proposition; Later Release identifies capabilities included in the full product vision but not required for the first pilot.

**Markers added in v0.2.** *(v0.2)* marks a requirement, rule or row added or changed in version 0.2. A status follows it: **Confirmed**, **Proposed**, **Open**, **Deferred** or **Superseded**, as in the decision log (`docs/00-governance/decision-log.md`), or **Implemented** when the capability is built. Identifiers in the form DEC-nnnn, FR-nnnn and NFR-nnnn refer to the decision log and the traceability matrix (`docs/00-governance/traceability.md`). "MP" refers to the Monetization Plan.

| **Baseline hierarchy**<br>The founder’s previously agreed product decisions are authoritative. Compatible ideas may be added only when they fit those decisions. Any conflict is resolved in favour of the existing product decisions and recorded in the decision register.<br><br>**From v0.2:** the SiMBBiZ Monetization Plan (`SIMBBIZ_Monetization_Plan.md`, 22 December 2026) is the leading document. Where it disagrees with this SRS or any other project document, the plan prevails (DEC-0064). The plan calls its prices and limits "proposals to test", so they are recorded here as **Proposed**; its "Still to decide" items are **Open** (§20). |
| --- |

# Contents

- 1. Introduction and purpose

- 2. Product overview and objectives

- 3. Scope and boundaries

- 4. Stakeholders, actors and permissions

- 5. Business model and business rules

- 6. Assumptions, dependencies and constraints

- 7. Functional requirements

- 8. User stories and acceptance criteria

- 9. Core workflows and use cases

- 10. Data architecture and database decisions

- 11. Logical data model and relationships

- 12. API and integration requirements

- 13. Analytics and event taxonomy

- 14. Non-functional requirements

- 15. Security, privacy and trust

- 16. Architecture and deployment strategy

- 17. Testing and acceptance strategy

- 18. Release roadmap and prioritization

- 19. Risks and mitigations

- 20. Open decisions and decision register

- Appendices: glossary, requirement conventions and traceability guidance

<div style="page-break-after: always;"></div>

# 1. Introduction and Purpose

## 1.1 Purpose

This Software Requirements Specification (SRS) defines the intended behaviour, scope, business rules, quality requirements, data concepts, integrations, architecture direction and delivery strategy for a responsive, installable digital platform that helps local vendors publish, showcase and demonstrate physical goods, and helps customers discover local stores and products.

The SRS is intended to guide product design, estimation, implementation, quality assurance, deployment and future change. It describes the full intended system. It does not require every capability to be delivered in the first release.

## 1.2 Product working name

Working name: Local Goods Discovery & Vendor Commerce Platform. The final product name, brand identity and public domain are not yet confirmed.

*(v0.2)* **Product name: SiMBBiZ** — spelled exactly so wherever people read it, with a wordmark-only logo (DEC-0036, Confirmed; typeface Proposed). The admin portal shows the same wordmark with an "ADMIN" tag (DEC-0048). The descriptive name above remains this document's subtitle. The apps currently run on Vercel-provided domains (DEC-0063); a custom public domain is still **Open** (OD-001).

## 1.3 Intended audience

- Founder / Product Owner

- Business stakeholders and pilot vendors

- Product designer and business analyst

- Software architect and engineering team

- Frontend, backend, mobile-web and integration developers

- QA engineers and security reviewers

- Operations, support and platform administrators

## 1.4 Requirement priority convention

| **Priority** | **Meaning** |
| --- | --- |
| **MUST** | **Required for the capability to satisfy its agreed purpose or boundary.** |
| **SHOULD** | **Important and expected, but may be deferred with an explicit product decision.** |
| **COULD** | **Optional enhancement that may be implemented when justified.** |
| **TBD** | **A decision or target has not yet been confirmed; do not implement an assumption as a fixed rule.** |

## 1.5 Product principle

| **Goods-only commerce discovery**<br>The platform supports people and businesses that have physical goods to sell, publish, showcase and demonstrate. It does not support service listings, service bookings or service-provider directories. |
| --- |

# 2. Product Overview and Objectives

## 2.1 Product vision

Provide local vendors with an accessible digital presence and product-discovery channel, while giving customers a useful, engaging way to discover physical goods from local businesses. The platform combines vendor storefronts, product catalogues, social discovery, promotional media, education, analytics and optional AI-powered marketing capabilities.

*(v0.2)* In the Monetization Plan's words: SiMBBiZ is a social commerce platform that puts a marketplace and a social space in one place. It is free to start and sell, and vendors pay to grow. Buyers pay nothing.

## 2.2 Product positioning

The platform is a local goods discovery and vendor enablement ecosystem. It is not initially a traditional end-to-end marketplace checkout system. Customers discover products and contact vendors directly, principally through WhatsApp or other vendor-provided contact channels. Buyer and seller negotiate and complete the transaction outside the platform.

## 2.3 Business objectives

- Enable vendors to create and maintain a shareable digital storefront without needing to build their own website.

- Help customers discover relevant physical products, stores and promotional demonstrations.

- Provide a low-friction adoption path, including free pilot onboarding and a value-first transition to paid vendor capabilities.

- Improve vendor digital capability through practical education and training.

- Provide vendors with useful store, product and engagement analytics.

- Use aggregated, privacy-conscious platform activity to inform product and business decisions.

- Create optional monetization through listing capacity, premium storefront capabilities, promotions, analytics and AI marketing tools.

- *(v0.2)* Earn revenue from vendors through paid plans (Growth, Business) and add-ons (extra product spaces, boosts, enhanced verification), against a 2027 target of 50,000,000 FCFA (MP §Summary, §Three scenarios). The plan's own estimates range from 2.9 to 45 million; they rest on assumed payment rates, not evidence from users.

- Build a modular foundation that can evolve from a pilot deployment into independently scalable services when justified.

## 2.4 Success measures

| **Measure** | **Definition** | **Status** |
| --- | --- | --- |
| **Vendor activation** | **Vendors who create a store and publish a meaningful product catalogue.** | **Pilot metric; threshold to confirm** |
| **Vendor retention** | **Vendors who continue updating or using their store over an agreed period.** | **Pilot metric; threshold to confirm** |
| **Product discovery** | **Product views, searches, saves, likes and visits to store pages.** | **Instrument from pilot** |
| **Vendor intent / inquiries** | **Tracked contact actions and confirmed inquiries, reported separately.** | **Instrument from pilot** |
| **Customer engagement** | **Follows, likes, comments, saves, reviews and repeat visits.** | **Instrument from pilot** |
| **Vendor value perception** | **Vendor feedback on usefulness, reach and business outcomes.** | **Qualitative and survey-based** |
| **Paid conversion** | **Vendors who choose a paid plan or optional paid service after experiencing value. *(v0.2)* Measured as the share of registered vendors on Growth and on Business; the plan's scenarios assume 3% / 6% / 12% on Growth and 0.5% / 1.5% / 3% on Business (worst / average / best).** | **Do not assume before measurement** |
| ***(v0.2)* Vendor registrations** | **Vendors registered by the end of each 2027 quarter. Full targets: 1,000 (Q1), 3,000 (Q2), 6,000 (Q3), 10,000 (Q4).** | **Target set by the Monetization Plan** |
| ***(v0.2)* Platform revenue** | **Vendor-to-platform revenue per quarter and per year. 2027 target: 50,000,000 FCFA. Scenario estimates: 2,880,000 / 13,500,000 / 45,000,000.** | **Target set by the plan; scenario figures are estimates** |
| ***(v0.2)* Revenue per registered vendor** | **Average monthly revenue per registered vendor. Scenarios: 160 / 375 / 750 FCFA; about 833 FCFA is needed to reach 50 million with full registrations.** | **Instrument once paid plans exist** |
| ***(v0.2)* Weekly-payment retention** | **Share of vendors on the weekly option who pay again in weeks 2, 3 and 4 (§7.10, FR-BILL-019).** | **Four-week test (MP)** |
| **Platform quality** | **Availability, performance, error rate, support response and security events.** | **Operational metrics** |

## 2.5 Pilot validation context

Approximately 70–80 vendors have agreed to register, upload products, actively participate in a pilot and provide feedback. This is an early supply-side validation signal. It is not evidence that all vendors will pay, that customer demand is proven, or that vendors will remain active after the pilot.

# 3. Scope and Boundaries

## 3.1 In-scope capabilities

- Anonymous product and store browsing, search and discovery.

- Unified user identity; optional account creation for persistent interactions; vendor onboarding as an additional capability of a user account.

- One main store per vendor, with multiple subordinate stores / departments under that main store.

- Physical product catalogue management, category-specific attributes, images, variants where relevant and availability status.

- Public storefronts and shareable product/store URLs.

- Social engagement: follows, likes, comments, saves, product reviews and store reviews.

- Short-form product demonstrations and vendor promotional media.

- WhatsApp click-to-chat and optional authorized WhatsApp Business integration.

- Basic inquiry / sales outcome reporting, with vendor confirmation for completed sales.

- Vendor analytics and aggregated platform intelligence for administrators.

- Vendor education, courses, assessments and training certificates.

- Business identity verification and moderation, separate from training certification.

- Optional AI marketing studio, including promotional scripts, captions, posters, voiceovers and AI-presenter videos.

- Optional subscription, listing-capacity, promoted placement and premium capability management.

- *(v0.2)* Vendor plans from the Monetization Plan — Starter (free), Growth and Business — with add-ons (extra product spaces, boosts labelled "Sponsored", enhanced verification), monthly or weekly payment by Mobile Money, and cash at rounded amounts (§5.2, §7.10). Values are Proposed.

- *(v0.2)* A separate staff admin portal for monitoring, moderation, analytics and account administration (DEC-0040, Implemented).

- *(v0.2)* Account messaging — email verification, welcome email and one-time codes by email, SMS or WhatsApp — for the platform's own accounts (DEC-0041, DEC-0042, DEC-0052, DEC-0057, Implemented).

- Administration, moderation, support, notifications, audit and platform configuration.

- Responsive installable Progressive Web App (PWA) for supported mobile and desktop browsers.

## 3.2 Explicitly out of scope

- Service listings of any kind, including barbering, electrical work, mechanics, photography, repair, consulting or design services.

- Service booking, appointments, service quotations, service schedules or provider dispatch.

- Buyer-to-vendor product checkout and payment processing in the initial product scope.

- Platform-managed delivery, shipping, fulfilment, courier assignment or returns logistics.

- Guaranteeing that a WhatsApp click results in a conversation, purchase or completed sale.

- Accessing or reading a vendor’s private personal WhatsApp conversations without an approved, authorized integration.

- Unauthorized downloading or copying of third-party videos from YouTube or other platforms.

- Claiming that a training certificate proves that a business is legally registered or trustworthy.

- Automatically treating AI-inferred purchase intent as a confirmed sale.

- *(v0.2)* Any charge to buyers: buyers pay nothing (MP §Summary).

- *(v0.2)* Selling reviews or ratings, or letting any paid option change them (MP §Why vendors would pay).

- *(v0.2)* Posts by shoppers, and person-to-person chat; only vendors post, through a store they own (DEC-0024).

## 3.3 Boundary between platform billing and product transactions

Although the platform does not process customer payments for goods, it may later process or record vendor-to-platform payments for subscriptions, listing capacity, advertising or AI marketing credits. These are separate financial workflows and must not be confused with customer payments to vendors.

*(v0.2)* Every payment in the Monetization Plan is of this kind: plan fees, extra product spaces, boosts and enhanced verification, paid by the vendor to the platform by Mobile Money or in cash. The plan's "Still to decide" list asks whether to add a **sales commission once payments happen inside the app**. That is **Open** (OD-024): it presupposes buyer payments inside the app, which §3.2, BR-013 and DEC-0002 exclude, so it cannot be adopted without an explicit scope decision.

## 3.4 Supported goods

The catalogue is intended for physical goods such as electronics, phones, clothing, footwear, accessories, groceries, packaged food, furniture, household items, personal-care products and agricultural goods. Category configuration will be extensible so the platform can add further physical-goods categories without changing the core product model.

# 4. Stakeholders, Actors and Permissions

## 4.1 Primary actors

| **Actor** | **Description** | **Typical capabilities** |
| --- | --- | --- |
| **Anonymous visitor** | **Person browsing without signing in.** | **Browse stores/products, search, view public content, open vendor contact links, share public links.** |
| **Registered user** | **Person with a platform account.** | **All visitor capabilities plus follow, like, comment, save, review, report and manage profile.** |
| **Vendor** | **Registered user who has completed vendor onboarding.** | **All registered-user capabilities plus manage vendor profile, main store, sub-stores, catalogue, promotional content and vendor analytics.** |
| **Vendor staff / delegated manager** | **Optional future capability. *(v0.2)* Offered as "staff accounts" on the Business plan (MP; Proposed). Not built.** | **Perform only store tasks explicitly delegated by the vendor owner.** |
| **Content creator** | **Future actor who may participate in vendor promotional campaigns.** | **Create or deliver campaign content under approved campaign terms.** |
| ***(v0.2)* Ambassador** | **Staff account registered by the Super Admin (DEC-0041). The plan's cost estimate pays ambassadors 100 FCFA per verified vendor (MP §Ambassador cost).** | **Every main-app feature except opening a store (DEC-0041); no admin portal access. Ambassador-specific features and vendor attribution are Open (OD-025).** |
| **Moderator** | **Authorized platform worker.** | **Review reports, moderate products/content/reviews and apply approved enforcement actions.** |
| **Support agent** | **Authorized support worker.** | **Handle support tickets and account/store issues within assigned permissions.** |
| **Administrator** | **Platform operator.** | **Manage users, vendors, categories, policies, plans, moderation, configuration and reports. *(v0.2)* Signs in to the separate admin portal (DEC-0040).** |
| **Super administrator** | **Highly privileged operator.** | **Manage admin roles, security settings and sensitive platform-level operations. *(v0.2)* The only role that registers Admin and Ambassador accounts (DEC-0041) and approves, suspends or closes stores (DEC-0034). Since 2026-12-31 the portal can also grant the Super Admin role; granting it replaces the Admin role (Implemented in commits 8d076b8 and 41221e8; no decision entry yet — Open, OD-029).** |

## 4.2 Identity and role model

A person has one unified user account. The account is not permanently classified as either “customer” or “vendor” at sign-up. A registered user may later complete vendor onboarding and gain vendor capabilities while retaining normal customer capabilities. A vendor may browse, follow, like, comment, save and review as an ordinary user, subject to applicable anti-abuse rules.

Anonymous visitors may browse public content. Persistent social actions require an authenticated account so the platform can associate the action with a user, enforce limits and support moderation.

## 4.3 High-level permission matrix

| **Capability** | **Visitor** | **Registered user** | **Vendor** | **Moderator / Admin** |
| --- | --- | --- | --- | --- |
| **Browse public stores/products** | **Yes** | **Yes** | **Yes** | **Yes** |
| **Search and view public content** | **Yes** | **Yes** | **Yes** | **Yes** |
| **Follow / like / comment / save** | **No** | **Yes** | **Yes** | **As permitted** |
| **Submit product/store review** | **No** | **Yes** | **Yes, subject to rules** | **Moderate** |
| **Create vendor store** | **No** | **Request onboarding** | **Yes** | **Admin support** |
| **Manage own products and content** | **No** | **No** | **Yes** | **Moderate / override** |
| **View vendor analytics** | **No** | **No** | **Own store(s)** | **Aggregated / authorized** |
| **Manage plans and platform billing** | **No** | **No** | **Own subscription** | **Administer** |
| **Moderate reports and content** | **No** | **No** | **Report own issue** | **Yes** |
| **Manage platform configuration** | **No** | **No** | **No** | **Admin only** |

## 4.4 Role-based access control

The implementation should use permissions rather than scattering role-name checks throughout the application. Administrative permissions must be separately assignable, logged and reviewable. Vendor ownership must be enforced server-side for every store, product, media, analytics and subscription operation.

# 5. Business Model and Business Rules

## 5.1 Value-first monetization

The platform should first demonstrate value to vendors. The pilot cohort is intended to register, publish products, actively use the platform and give feedback. The platform must not assume that pilot vendors have agreed to pay. Paid plans and optional services should be introduced only after product value and willingness to pay have been tested.

*(v0.2)* The Monetization Plan keeps this approach (DEC-0006 and CD-010 stay **Confirmed**): Starter is free, so vendors can start and sell without paying, and vendors pay only to grow. Buyers pay nothing. The plan's prices and limits are proposals to test, and its revenue scenarios are estimates built on assumed payment rates. The plan's levers for conversion are: **proof first** (show each vendor their views and enquiries, then offer a boost or upgrade); **clear steps** (a vendor buying many extra spaces can see that Growth is better value); **habit around results** (post, get a buyer response, receive a notification, post again); and **trust** (reviews and ratings are never for sale).

## 5.2 Potential revenue streams

*(v0.2)* §5.2.1 to §5.2.3 come from the Monetization Plan and take precedence over the list below (DEC-0064). All amounts are in FCFA (XAF, DEC-0017). **Status: Proposed (to test).**

### 5.2.1 Plans

| **Plan detail** | **Starter** | **Growth** | **Business** |
| --- | --- | --- | --- |
| **Price per month** | **Free** | **3,000** | **7,000** |
| **Product spaces** | **10** | **40** | **150** |
| **Reel length** | **30 seconds** | **2 minutes** | **3 minutes** |
| **Reels per month** | **8** | **30** | **60** |
| **Analytics** | **Basic counts** | **Views and enquiries** | **Detailed** |
| **Extras** | **—** | **Store customisation** | **Customisation and staff accounts** |

### 5.2.2 Add-ons

| **Add-on** | **Price** |
| --- | --- |
| **One extra product space** | **200 per month** |
| **Boost, 3 days** | **500** |
| **Boost, 7 days** | **1,000** |
| **Enhanced verification (shop visit)** | **2,000 per year** |

Boosted posts are labelled "Sponsored". A basic verification check (phone, ID, business details) stays free. Enhanced verification is left out of the plan's revenue estimates.

### 5.2.3 Weekly payment option

Vendors can pay for Growth or Business by the week, so each payment is smaller. Weekly costs a little more over a year; monthly stays the cheaper choice.

| **Plan** | **Weekly** | **Monthly** | **52 weekly payments** | **12 monthly payments** | **Extra for weekly** |
| --- | --- | --- | --- | --- | --- |
| **Growth** | **799** | **3,000** | **41,548** | **36,000** | **about 15%** |
| **Business** | **1,799** | **7,000** | **93,548** | **84,000** | **about 11%** |

- Show both choices side by side, with the line "Pay monthly and save".
- Take Mobile Money. For cash, use 800 and 1,800.
- Send a reminder before the week ends.
- If a vendor does not renew, hide the extra products instead of deleting them.
- Run a four-week test with a small group of vendors before keeping the option (FR-BILL-019). The 2027 scenarios assume monthly prices and do not include weekly payments.

### 5.2.4 Earlier list of potential streams (v0.1)

The streams below were listed in v0.1. Plans, extra spaces, boosts and store customisation are now covered by §5.2.1 to §5.2.3. Advanced analytics maps to the plans' analytics levels. AI marketing credits and creator campaigns are not in the Monetization Plan; they remain later capabilities (§18.1), with no price set.

- Product listing capacity above a configurable free allowance.

- Premium storefront customization and vendor tools.

- Featured products, featured stores and clearly labelled sponsored placements.

- Advanced vendor analytics and business insights.

- AI marketing generation credits or packages.

- Optional creator promotional campaigns and campaign management.

~~Illustrative initial listing allowance previously discussed: up to 10 products on a free plan.~~ *(v0.2, Superseded by the Monetization Plan — Starter: 10 product spaces, Proposed to test.)* This is a proposed commercial parameter, not a final price or permanent entitlement; it must be configurable by administrators. The platform setting `catalogue.free_listing_limit` currently defaults to **25**; whether to set it to the plan's 10 is **Open** (OD-030). *(v0.2.3: Superseded by DEC-0067 — ~~50~~ 10 product spaces on the 30-day trial (v0.2.4, DEC-0068: the Monetization Plan's Starter value), then the paid plan's spaces.)*

## 5.3 Business rules

| **Rule ID** | **Business rule** |
| --- | --- |
| **BR-001** | **A user may browse public product and store content without creating an account.** |
| **BR-002** | **An account is required for persistent follows, likes, comments, saves, reviews and other identity-bound social actions.** |
| **BR-003** | **A user account may gain vendor capabilities by completing vendor onboarding; a second account is not required.** |
| **BR-004** | **A vendor may own one main store. The main store may contain multiple subordinate stores / departments.** |
| **BR-005** | **Sub-stores must belong to the same vendor as their main store and cannot be reassigned to another vendor without a controlled administrative process.** |
| **BR-006** | **Products must be physical goods. Service offerings are prohibited.** |
| **BR-007** | **A product must belong to a valid store node and product category before publication.** |
| **BR-008** | **Category-specific product attributes must be validated against the configured category attribute definitions.** |
| **BR-009** | **A product may have zero or more media assets and may have variants where the category and product model require them.** |
| **BR-010** | **A public product/store page must display vendor identity and a clear contact route.** |
| **BR-011** | **Contact clicks and observed WhatsApp messages are different metrics; a click is not evidence of a completed inquiry or sale.** |
| **BR-012** | **A completed sale recorded in platform analytics must be vendor-confirmed or supported by a future explicitly authorized source; AI alone cannot confirm it.** |
| **BR-013** | **The platform is not the merchant of record for vendor goods and does not manage buyer checkout or delivery in the initial scope.** |
| **BR-014** | **Vendor-to-platform subscription or optional-service billing is distinct from transactions between customers and vendors.** |
| **BR-015** | **Training completion and training certificates do not represent business identity verification.** |
| **BR-016** | **Verified Business status must be based on a separate documented verification process.** |
| **BR-017** | **Only content a vendor or creator owns or is authorized to use may be uploaded or promoted.** |
| **BR-018** | **External video downloads are not supported unless a future integration is expressly authorized by the source platform and rights holder.** |
| **BR-019** | **AI-generated media must be subject to usage limits, cost controls, safety checks and appropriate disclosure.** |
| **BR-020** | **Paid promotional placement must be clearly distinguishable from organic discovery.** |
| **BR-021** | **Platform analytics must collect only defined events necessary for product, vendor and operational purposes.** |
| **BR-022** | **Customer personal data must not be exposed to vendors merely because the customer viewed a product or store.** |
| **BR-023** | **Review eligibility, one-review rules, edits and moderation must be configurable and resistant to abuse.** |
| **BR-024** | **A vendor can be suspended or a listing removed following a documented moderation decision and appeal path.** |
| **BR-025** | **All critical administrative actions and material vendor-account changes must be auditable.** |
| ***(v0.2)* BR-026** | **Buyers pay nothing. Every platform charge is vendor-to-platform (MP §Summary). Confirmed.** |
| ***(v0.2)* BR-027** | **Reviews and ratings are never for sale (MP §Why vendors would pay). No plan, boost or verification may add, remove, hide or reorder them (Proposed reading of the rule).** |
| ***(v0.2)* BR-028** | **Boosted posts and products are labelled "Sponsored" (MP §Add-ons); refines BR-020.** |
| ***(v0.2)* BR-029** | **Basic verification (phone, ID, business details) is free. Enhanced verification (a shop visit) is a paid yearly add-on. Both stay separate from training certificates (BR-015).** |
| ***(v0.2)* BR-030** | **When a vendor does not renew, products above the remaining allowance are hidden, not deleted, and return when the vendor renews (MP §Weekly payment option). The plan states this for the weekly option; applying it to monthly plans and extra spaces is Proposed. Which products are hidden first is Open (OD-026).** |
| ***(v0.2)* BR-031** | **Monthly payment is always the cheaper choice over a year. Weekly and monthly are shown side by side with "Pay monthly and save" (MP).** |
| ***(v0.2)* BR-032** | **Plan prices, product spaces, reel length and count, boost prices and durations, and weekly and cash amounts are configuration, not code (DEC-0006). The Monetization Plan supplies the first values to test.** |
| ***(v0.2)* BR-033** | **A vendor account is active as soon as onboarding completes. Each new store waits for Super Admin approval; vendors can only hide (draft) or show (publish) an approved store, and can delete their own store after typing its name (DEC-0034). Implemented.** |
| ***(v0.2)* BR-034** | **Only vendors post (photos, videos, announcements, statuses), through a store they own. Shoppers never post and there is no person-to-person chat (DEC-0024). Implemented.** |
| ***(v0.2)* BR-035** | **People follow, like and review stores and their products and posts, never other people (DEC-0029). Implemented.** |
| ***(v0.2)* BR-036** | **A store cannot hold two non-deleted products with the same name, compared without case and surrounding spaces (DEC-0033). Implemented; the per-store scope is Proposed.** |
| ***(v0.2)* BR-037** | **Deleting a store or product ends the activity on it (follows, likes, saves, comments, reviews, posts). Counts and lists show only live accounts and items that still exist (DEC-0062). Implemented.** |

## 5.4 Trust and reputation rules

Reviews and public ratings can materially affect a vendor’s reputation. The system should apply rate limits, duplicate detection, report workflows, review moderation and transparent enforcement. WhatsApp contact is not proof of purchase; therefore, any “verified purchase” label must not be used unless a credible verification method is added and approved.

*(v0.2)* Reviews and ratings are never for sale (BR-027), and boosts carry a "Sponsored" label (BR-028), so paid visibility never passes for earned reputation.

## 5.5 2027 scenarios *(v0.2)*

From the Monetization Plan. These are estimates built on assumed payment rates, not evidence from users.

| **Assumption** | **Worst** | **Average** | **Best** |
| --- | --- | --- | --- |
| **Registrations reached, as share of target** | **30%** | **60%** | **100%** |
| **Vendors registered by December** | **3,000** | **6,000** | **10,000** |
| **Vendors on Growth** | **3%** | **6%** | **12%** |
| **Vendors on Business** | **0.5%** | **1.5%** | **3%** |
| **3-day boosts per 100 vendors per month** | **3** | **8** | **20** |
| **Vendors buying 5 extra spaces** | **2%** | **5%** | **8%** |
| **Average revenue per registered vendor per month** | **160** | **375** | **750** |

The full quarterly targets are 1,000, 3,000, 6,000 and 10,000 registrations.

| **Quarter** | **Worst** | **Average** | **Best** |
| --- | --- | --- | --- |
| **Q1** | **144,000** | **675,000** | **2,250,000** |
| **Q2** | **432,000** | **2,025,000** | **6,750,000** |
| **Q3** | **864,000** | **4,050,000** | **13,500,000** |
| **Q4** | **1,440,000** | **6,750,000** | **22,500,000** |
| **2027 total** | **2,880,000** | **13,500,000** | **45,000,000** |
| **Monthly rate in Q4** | **480,000** | **2,250,000** | **7,500,000** |

Each quarter's registration figure is counted for all three of its months, with no vendors leaving and no yearly discounts. This makes all three totals optimistic.

**Ambassador cost.** At 100 FCFA per verified vendor, and if every registered vendor qualifies, ambassador payments would be 300,000 (worst), 600,000 (average) and 1,000,000 (best). Hosting, video storage, staff, marketing, payment fees, taxes and investor profit share are not yet deducted.

**What each case means.**

- **Worst:** revenue will not support much spending. Keep costs very low, stay in Buea and fix the reason vendors are not paying.
- **Average:** there is a real base, but the 50 million target is far off. Improve payment rates before expanding widely.
- **Best:** still 5 million short of target. Reaching 50 million with full registrations needs about 833 FCFA per registered vendor per month.

# 6. Assumptions, Dependencies and Constraints

## 6.1 Assumptions

- The first market is Cameroon, with an initial vendor pilot cohort of approximately 70–80 participants.

- Pilot vendors will register, upload physical goods and actively provide feedback.

- Vendors will generally handle customer conversations and product transactions outside the platform.

- WhatsApp is an important contact channel, but the platform must not rely on WhatsApp as the only possible contact method.

- The first delivery target is a responsive web application that can be installed as a PWA on supported devices.

- ~~English is an initial working language; French and other language support need explicit confirmation.~~ *(v0.2, Superseded)* English and French at launch (DEC-0020, Confirmed); translation ownership and fallback rules remain Open.

- FCFA / XAF is the expected default currency for the initial Cameroon market; multi-currency support should be possible in the data model. *(v0.2)* Confirmed: XAF, stored as integer amounts with ISO 4217 codes (DEC-0017).

- *(v0.2)* Operations start in Buea, Cameroon; the plan's worst case advises staying there until vendors pay (MP).

- *(v0.2)* Vendors pay the platform by Mobile Money; cash is accepted at rounded amounts (MP). The plan's payment rates are assumptions, not measurements.

## 6.2 External dependencies

- Hosting provider, domain, TLS certificates, DNS and deployment environment. *(v0.2)* The web app, the admin portal and the API run on Vercel, on Vercel-provided domains; the apps forward `/api/v1/*` to the Production API, and protected Preview deployments use it too (DEC-0063, Confirmed; verification pending). Local development uses Docker Compose for PostgreSQL only (DEC-0022). Database hosting for production is not recorded in a decision.

- Object storage and content delivery for product images and videos. *(v0.2)* Cloudinary, with signed uploads and server-side verification (DEC-0016, DEC-0037).

- Email / SMS / push notification providers, depending on selected channels. *(v0.2)* Brevo for account email and SMS (DEC-0057; SMS off until credits are bought). Firebase Authentication for Google sign-in (DEC-0043).

- WhatsApp Business Platform / Cloud API, if and when the optional authorized integration is enabled. *(v0.2)* Also used by the platform's own business number to send account codes, as a reply after the person writes first (DEC-0042, DEC-0052); Meta credentials are Open.

- AI model and media-generation providers for optional AI marketing capabilities.

- Payment provider for vendor-to-platform subscriptions or credits, if monetization is enabled. *(v0.2)* Mobile Money (MP); the provider or aggregator is Open (OD-027). *(v0.2.3: Fapshi, DEC-0067.)*

- Search, maps/geolocation and analytics services, where selected.

## 6.3 Constraints

| **Constraint** | **Implication** |
| --- | --- |
| **Physical goods only** | **All category, catalogue, discovery and storefront workflows must exclude services.** |
| **No buyer checkout or delivery management initially** | **Product pages direct customers to vendor contact methods; no order lifecycle or fulfilment promise.** |
| **Privacy and platform terms** | **WhatsApp, AI, analytics and media integrations must operate within applicable laws, consents and provider policies.** |
| **Early-stage operating capacity** | **Architecture and operational complexity must be proportionate to actual traffic and team capability.** |
| **AI media cost** | **AI generation must use quotas, credits, cost tracking and abuse controls.** |
| **Vendor adoption** | **The product must be usable by vendors with varying digital skills and device/network conditions.** |

## 6.4 Items not yet fixed

Exact prices, subscription periods, free listing limit, supported payment gateway, hosting vendor, database deployment topology, concurrency target, SLA, final language set, verification evidence requirements, content-retention periods and legal wording remain open. The system should make configurable commercial parameters configurable rather than hardcoding them.

*(v0.2)* Status of these items:

| **Item** | **Status** | **Source** |
| --- | --- | --- |
| **Prices, product spaces, reel limits, add-on prices** | **Proposed (to test); final values Open (OD-021)** | **MP §Plans, §Add-ons, §Still to decide** |
| **Subscription periods** | **Monthly, with a weekly option for Growth and Business (Proposed; four-week test)** | **MP §Weekly payment option** |
| **Free listing limit** | **~~Starter: 10 product spaces (Proposed); current setting 25 (OD-030)~~ v0.2.3: trial ~~50~~ 10 product spaces for 30 days (v0.2.4, DEC-0068), then the paid plan (DEC-0067)** | **MP §Plans; `catalogue.free_listing_limit`** |
| **Payment method / gateway** | **Mobile Money through Fapshi (DEC-0067); cash Open (OD-027)** | **MP §Weekly payment option** |
| **Hosting vendor** | **Vercel (Confirmed; verification pending)** | **DEC-0063** |
| **Database deployment topology** | **Open** | **DEC-0022 leaves production open** |
| **Concurrency target and SLA** | **Set from measured pilot baselines** | **DEC-0019** |
| **Language set** | **English and French at launch (Confirmed)** | **DEC-0020** |
| **Content-retention periods** | **2 years active, 5 years archive, then anonymised (Confirmed base policy)** | **DEC-0018** |
| **Verification evidence** | **Basic check free (phone, ID, business details); enhanced check by shop visit; evidence detail Open (OD-005)** | **MP §Add-ons** |
| **Running costs and break-even point** | **Open (OD-022)** | **MP §Still to decide** |
| **Legal wording** | **Open** | **—** |

# 7. Functional Requirements

The requirements below define the full intended system. “MVP/Pilot” indicates a proposed early implementation priority; it does not remove later requirements from the product vision. Acceptance statements are intended to be testable and will be expanded into detailed QA test cases.

## 7.1 Identity, authentication and user profiles

| **ID** | **Requirement** | **Priority** | **Acceptance / verification** |
| --- | --- | --- | --- |
| **FR-IAM-001** | **The system shall allow a visitor to browse public stores, products and public promotional content without signing in.** | **MUST** | **Open public pages in a signed-out session; no account prompt blocks browsing.** |
| **FR-IAM-002** | **The system shall allow a person to create one unified user account.** | **MUST** | **A new account is created with a unique verified login identifier.** |
| **FR-IAM-003** | **The registration flow shall not require a person to select “customer” or “vendor” as a permanent account type.** | **MUST** | **Signup completes without a customer/vendor choice.** |
| **FR-IAM-004** | **The system shall support secure sign-in, sign-out, account recovery and session revocation.** | **MUST** | **Authentication and recovery flows work, and revoked sessions cannot continue using protected APIs.** |
| **FR-IAM-005** | **The system shall allow a registered user to create and update a public or semi-public profile using configurable privacy settings.** | **SHOULD** | **User can edit profile fields and preview what is visible.** |
| **FR-IAM-006** | **The system shall require authentication for follows, likes, comments, saves, reviews and other persistent social actions.** | **MUST** | **Anonymous attempts are prompted to sign in; authenticated actions are attributed to the user.** |
| **FR-IAM-007** | **The system shall allow an existing user to complete vendor onboarding without creating a second account.** | **MUST** | **The same user ID is associated with a vendor profile after onboarding.** |
| **FR-IAM-008** | **The system shall support role- and permission-based access for vendor, moderator, support, administrator and super-administrator capabilities.** | **MUST** | **Unauthorized roles receive access denied responses and cannot access protected screens/actions.** |
| **FR-IAM-009** | **The system shall provide account deactivation and a controlled account deletion / data request workflow.** | **SHOULD** | **Requests are authenticated, logged and processed according to retention/legal requirements.** |
| ***(v0.2)* FR-IAM-010** | **The system shall let people sign up, sign in and sign out with Google (through Firebase), link a Google account to an existing account with the same email, and confirm a first Google sign-up on a second device by number match.** *(Implemented · DEC-0043 · FR-0200, FR-0201)* | **MUST** | **An unregistered Google account is told to sign up first; a linked account keeps all its resources; only the SiMBBiZ session is kept in the browser.** |
| ***(v0.2)* FR-IAM-011** | **The system shall confirm a new email-and-password account by an emailed link and a number match, then sign the person in.** *(Implemented · DEC-0057 · FR-0213; values Proposed)* | **MUST** | **A wrong pick cancels the check; the link expires after 30 minutes; existing accounts are unaffected.** |
| ***(v0.2)* FR-IAM-012** | **The system shall let a person reset a forgotten password with an 8-digit code, after choosing email, SMS or WhatsApp; WhatsApp codes are sent as a reply after the person messages the SiMBBiZ number.** *(Implemented · DEC-0041, DEC-0051, DEC-0052, DEC-0057 · FR-0198, FR-0199, FR-0204, FR-0205, FR-0211)* | **MUST** | **Replies never reveal whether an account exists; a channel reported off shows "Not available right now"; a reset signs the account out everywhere.** |
| ***(v0.2)* FR-IAM-013** | **The system shall take phone numbers as a country code plus a number, with Cameroon (+237) chosen by default.** *(Implemented · DEC-0053 · FR-0206)* | **SHOULD** | **The country picker lists Cameroon first; the stored number includes the country code.** |
| ***(v0.2)* FR-IAM-014** | **Only the Super Admin shall register Admin and Ambassador accounts; each starts pending activation and the owner sets their own password with an 8-digit code sent to their email. Ambassadors cannot open a store.** *(Implemented · DEC-0041 · FR-0193, FR-0194)* | **MUST** | **A pending account cannot sign in; the Super Admin sees a confirmation and can resend the code; onboarding is refused for ambassadors.** |
| ***(v0.2)* FR-IAM-015** | **The system shall send account email (verification, codes, welcome, password changed) and SMS through Brevo, using one frameless, centred email layout.** *(Implemented · DEC-0057, DEC-0058 · FR-0210, FR-0212; SMS off until credits are bought)* | **SHOULD** | **The API key stays server-side; reserved test domains are never sent to; every email has a plain-text part.** |

## 7.2 Vendor onboarding and store management

| **ID** | **Requirement** | **Priority** | **Acceptance / verification** |
| --- | --- | --- | --- |
| **FR-STORE-001** | **The system shall allow an authenticated user to apply for vendor capability and provide required vendor profile information.** *(v0.2: the vendor account is active at once, DEC-0034)* | **MVP** | **Onboarding captures required fields and creates a pending or active vendor profile.** |
| **FR-STORE-002** | **The system shall support one main store for each vendor.** | **MUST** | **Database and service validation prevent a second root store for the same vendor.** |
| **FR-STORE-003** | **The system shall allow a vendor to create multiple sub-stores / departments under the main store.** | **MUST** | **Vendor can create, edit, deactivate and order sub-stores.** |
| **FR-STORE-004** | **The system shall capture store name, description, category, contact details, operating location and branding assets.** | **MVP** | **Valid store profile can be saved and rendered publicly.** |
| **FR-STORE-005** | **The system shall generate a unique, shareable public URL for each main store and eligible sub-store.** | **MVP** | **URL is unique, resolves to the correct store and can be shared.** |
| **FR-STORE-006** | **The system shall allow vendors to update store description, logo, banner, contact information and visibility settings.** | **MVP** | **Changes are validated, saved and reflected in public view.** |
| **FR-STORE-007** | **The system shall allow vendors to set the status of a store or sub-store to draft, active, suspended or closed, subject to permissions.** *(v0.2, Superseded by FR-STORE-011)* | **SHOULD** | **Status transitions follow configured rules and are audited.** |
| **FR-STORE-008** | **The system shall aggregate main-store product and engagement summaries across its sub-stores.** | **SHOULD** | **Main-store dashboard totals reconcile to child store records.** |
| **FR-STORE-009** | **The system shall display a clear vendor contact route on public store pages.** | **MVP** | **A customer can open the configured contact method from the store page.** |
| **FR-STORE-010** | **The system shall support future delegated staff access without requiring a separate vendor identity model.** *(v0.2: offered as "staff accounts" on the Business plan, MP; Proposed; see FR-BILL-018)* | **COULD** | **Permission design supports scoped staff assignments when released.** |
| ***(v0.2)* FR-STORE-011** | **Store status (pending, active, suspended, closed) shall be set only by the Super Admin; new stores start pending. Vendors shall only hide (draft) or show (publish) an active store.** *(Implemented · DEC-0034 · FR-0175–FR-0177)* | **MUST** | **A vendor sending a status gets 403 STORE_STATUS_ADMIN_ONLY; a store is public only when active and published; suspensions need a duration or end time.** |
| ***(v0.2)* FR-STORE-012** | **A vendor shall be able to delete their own store after typing its name; deleting a store or a product ends the follows, likes, saves, comments, reviews and posts on it.** *(Implemented · DEC-0034, DEC-0062 · FR-0178, FR-0217)* | **MUST** | **Deletion is soft and audited; stores with live sub-stores cannot be deleted; counts drop the ended activity.** |

## 7.3 Product catalogue and physical-goods data

| **ID** | **Requirement** | **Priority** | **Acceptance / verification** |
| --- | --- | --- | --- |
| **FR-CAT-001** | **The system shall allow authorized vendors to create, view, update, archive and delete their own product listings.** | **MVP** | **Vendor CRUD actions affect only authorized store products.** |
| **FR-CAT-002** | **A product listing shall include name, description, price, currency, category, status and owning store.** | **MVP** | **Required fields are validated before publication.** |
| **FR-CAT-003** | **The system shall support multiple images and eligible promotional media assets per product.** | **MVP** | **Vendor can upload/reorder/remove media; customer view displays approved media.** |
| **FR-CAT-004** | **The system shall support category-specific product attributes using configurable category attribute definitions.** | **MUST** | **A phone category can request RAM/storage while clothing can request size/colour; unrelated fields are not forced on every product.** |
| **FR-CAT-005** | **The system shall validate attribute values against the selected category definition, including type, required status and allowed values.** | **MUST** | **Invalid or missing required attributes are rejected with actionable validation feedback.** |
| **FR-CAT-006** | **The system shall support configurable product categories and subcategories.** | **MVP** | **Admin can create, edit, reorder and deactivate categories.** |
| **FR-CAT-007** | **The system shall support product variants when appropriate, such as size, colour or storage configuration.** | **SHOULD** | **A product may define variants with their own option values and optional price/availability overrides.** |
| **FR-CAT-008** | **The system shall support a product availability status such as available, out of stock, temporarily unavailable or discontinued.** | **MVP** | **Vendor can update availability and public pages display current status.** |
| **FR-CAT-009** | **The system shall support optional stock quantity fields without claiming to provide full warehouse or fulfilment management.** | **SHOULD** | **Quantity is optional and does not create a buyer order or delivery workflow.** |
| **FR-CAT-010** | **The system shall enforce configurable listing limits based on the vendor’s plan or pilot entitlement.** *(v0.2: plan values are Starter 10, Growth 40, Business 150 product spaces plus extra spaces, MP, Proposed. Implemented today as the larger of `catalogue.free_listing_limit` (default 25) and the entitlement's `max_products`.)* | **MVP** | **A vendor cannot publish above the active limit unless the plan/entitlement allows it.** |
| **FR-CAT-011** | **The system shall allow draft, pending review, published, rejected, archived and removed product states.** | **MVP** | **Only permitted states are publicly visible; transitions are logged.** |
| **FR-CAT-012** | **The system shall provide product reporting and moderation workflows.** | **MVP** | **A user can report a listing and an authorized moderator can resolve the case.** |
| **FR-CAT-013** | **The system shall prevent service listings and service-oriented category types from being published.** | **MUST** | **Service-like listings are rejected or removed under the goods-only policy.** |
| **FR-CAT-014** | **The system shall support product sharing through a canonical public URL.** | **MVP** | **Shared URL opens the corresponding product page.** |
| **FR-CAT-015** | **The system shall retain a record of significant product status changes for audit and troubleshooting.** | **SHOULD** | **History records actor, action and timestamp.** |
| ***(v0.2)* FR-CAT-016** | **A store shall not hold two non-deleted products with the same name, compared without case and surrounding spaces.** *(Implemented · DEC-0033 · FR-0174)* | **MUST** | **A duplicate returns 409 DUPLICATE_PRODUCT; different stores may use the same name.** |

## 7.4 Search, discovery and storefront experience

| **ID** | **Requirement** | **Priority** | **Acceptance / verification** |
| --- | --- | --- | --- |
| **FR-DISC-001** | **The system shall provide browseable product categories and subcategories.** | **MVP** | **A visitor can navigate the category hierarchy.** |
| **FR-DISC-002** | **The system shall allow customers to search public products and stores by relevant text fields.** | **MVP** | **Search returns relevant public records and handles no-result states.** |
| **FR-DISC-003** | **The system shall support filters for relevant product attributes, category, price range, availability and location where data is available.** | **SHOULD** | **Filters are applicable to category attribute definitions and return matching records.** |
| **FR-DISC-004** | **The system shall provide public product detail pages with product media, description, price, availability, store identity and contact route.** | **MVP** | **All required public fields render correctly.** |
| **FR-DISC-005** | **The system shall provide public main-store and sub-store pages.** | **MVP** | **A visitor can browse the store profile and its published products.** |
| **FR-DISC-006** | **The system shall support featured, trending, recently added and popular product/store collections.** | **SHOULD** | **Collections use documented ranking rules and exclude unpublished content.** |
| **FR-DISC-007** | **The system shall support local discovery using vendor-provided store location at a precision appropriate to the product.** | **SHOULD** | **Location filters or nearby discovery use store location only when available and permitted.** |
| **FR-DISC-008** | **The system shall provide a useful empty state when no products match a search.** | **MVP** | **No-result page offers category suggestions or query adjustment without exposing private data.** |
| **FR-DISC-009** | **The system shall distinguish sponsored content from organic ranking and recommendations.** | **MUST** | **Sponsored cards carry a visible label.** |
| **FR-DISC-010** | **The discovery ranking process shall not rely only on popularity; it should consider relevance, quality, freshness and opportunity for newer vendors.** | **SHOULD** | **Ranking logic is documented, configurable and periodically evaluated for unfair outcomes.** *(v0.2: the discovery pipeline, FR-DISC-013 to FR-DISC-016, DEC-0065)* |
| ***(v0.2)* FR-DISC-011** | **Shared product and store links shall show a preview card with the item's image, name and a short description.** *(Implemented · DEC-0059 · FR-0214)* | **SHOULD** | **Open Graph and Twitter-card tags on /product/{slug} and /store/{slug}; public items only.** |
| ***(v0.2)* FR-DISC-012** | **Long lists shall use numbered pages, with the page kept in the URL.** *(Implemented for Updates · DEC-0039 · FR-0188; other lists Proposed)* | **SHOULD** | **Reload, shared links and Back return to the same page; a page past the end falls back to the last page.** |
| ***(v0.2)* FR-DISC-013** | **A discovery pipeline shall order the reels feed: a shuffle fixed for each visit in which every reel has the same chance of any position; for signed-in people with activity, about 70% of slots from stores and categories they engage with and the rest open discovery; the tapped reel first; the same store not twice in a row while another has reels left.** *(Implemented for reels · DEC-0065 · FR-0231; weights Proposed)* | **SHOULD** | **The same visit gives the same order with no repeats across pages; a new visit reshuffles; the share is the setting `discovery.interest_share`.** |
| ***(v0.2)* FR-DISC-014** | **Reels a signed-in person watched (two seconds on screen) on an earlier visit shall come after every unseen reel.** *(Implemented · DEC-0065 · FR-0232; values Proposed)* | **SHOULD** | **Guests are not recorded; history is deleted with the account and after 90 days; every view is a `USER_VIEWED_REEL` event.** |
| ***(v0.2)* FR-DISC-015** | **The same pipeline shall order the Home rails, Explore's default product order and the stores directory; search relevance and the explicit sorts stay as they are.** *(Implemented · DEC-0065 · FR-0233: Home "Picked for you" and "Stores to discover", Explore "For you" by default; products already viewed are not moved back; store interest Proposed)* | **SHOULD** | **Products and stores of every variety keep a fair chance; personal interests apply as for reels.** |
| ***(v0.2)* FR-DISC-016** | **The pipeline shall show boosted products, stores and posts in "Sponsored" slots, at most 1 in every 6 items; staff (Admin or Super Admin) switch a boost on with start and end dates until payment is built.** *(Implemented · DEC-0065, DEC-0066 · FR-0234; slots 6, 12, … and the label in the pipeline feeds Proposed; see FR-BILL-011)* | **SHOULD** | **Every boosted item carries the "Sponsored" label; a boost stops at its end date; boosts never change reviews or ratings (BR-027).** |
| ***(v0.2.2)* FR-DISC-017** | **Staff shall be able to change the dates of, or end, the boosts staff switched on, and shall never be able to change or end a boost a vendor paid for. A boost on a hidden or removed item shall not be shown while the item is hidden, and its end date shall not move.** *(Confirmed and Implemented · DEC-0066 · FR-0235)* | **SHOULD** | **The API refuses every change to a paid boost (409 BOOST_LOCKED), for the Super Admin too; every staff change is in the audit log; the portal marks a boost on a hidden item "not shown".** |

## 7.5 Social engagement, ratings and reviews

| **ID** | **Requirement** | **Priority** | **Acceptance / verification** |
| --- | --- | --- | --- |
| **FR-SOC-001** | **The system shall allow registered users to follow and unfollow stores.** | **MVP** | **Follow state is persisted per user and store and can be reversed.** |
| **FR-SOC-002** | **The system shall allow registered users to like and unlike eligible products and promotional posts.** | **MVP** | **Like state is unique per user and target.** |
| **FR-SOC-003** | **The system shall allow registered users to comment on eligible products and promotional posts.** | **SHOULD** | **Comments are stored with author, target, timestamps and moderation status.** |
| **FR-SOC-004** | **The system shall allow registered users to save products and promotional content to personal saved lists.** | **SHOULD** | **Saved items are private by default and retrievable by the owner.** |
| **FR-SOC-005** | **The system shall allow registered users to submit product reviews with a rating and optional text.** | **SHOULD** | **Rating range and eligibility rules are validated.** |
| **FR-SOC-006** | **The system shall allow registered users to submit store reviews with a rating and optional text.** | **SHOULD** | **Store reviews are associated with the selected main store or sub-store.** |
| **FR-SOC-007** | **The system shall keep product reviews distinct from store reviews.** | **MUST** | **Product reviews do not accidentally alter store review records or vice versa.** |
| **FR-SOC-008** | **The system shall provide reporting, moderation, edit and removal rules for comments and reviews.** | **MUST** | **A report creates a moderation case; moderator actions are audited.** |
| **FR-SOC-009** | **The system shall show aggregate ratings only when enough valid reviews meet configured display rules.** | **SHOULD** | **Displayed average and count are computed from eligible reviews.** |
| **FR-SOC-010** | **The system shall apply safeguards against duplicate, spam or abusive engagement.** | **SHOULD** | **Rate limits, duplicate checks and enforcement are testable.** |
| **FR-SOC-011** | **The system shall notify users about relevant engagement on their content and stores they follow, according to notification preferences.** | **SHOULD** | **Notification preferences and event rules are respected.** |
| ***(v0.2)* FR-SOC-012** | **Follows, likes and reviews shall target stores and their products and posts, never people; a profile shows whom the person follows and what they saved, not follower counts.** *(Implemented · DEC-0029 · FR-0155)* | **MUST** | **No follow or like action exists on user profiles; store engagement rolls up to the owning vendor in the Studio.** |
| ***(v0.2)* FR-SOC-013** | **Only vendors shall post, through a store they own; there shall be no person-to-person chat.** *(Implemented · DEC-0024 · FR-0150)* | **MUST** | **Non-vendors who tap "Add status" or "Share" are routed to vendor onboarding.** |

## 7.6 Promotional content and media

| **ID** | **Requirement** | **Priority** | **Acceptance / verification** |
| --- | --- | --- | --- |
| **FR-MEDIA-001** | **The system shall allow vendors to publish eligible product demonstration and promotional posts.** | **SHOULD** | **Vendor can create, preview, submit and publish an approved post.** |
| **FR-MEDIA-002** | **The system shall support short-form vertical video as a promotional content format.** *(v0.2: Implemented as reels with a 30-second limit, DEC-0037. Plan-based lengths — 30 seconds, 2 minutes, 3 minutes — and monthly reel counts come from the MP, Proposed; see FR-BILL-016.)* | **Later** | **Upload and playback work within configured duration, size and codec limits.** |
| **FR-MEDIA-003** | **The system shall associate promotional content with a vendor, store and optionally one or more products.** | **SHOULD** | **A post can link to a store and tagged product detail pages.** |
| **FR-MEDIA-004** | **The system shall support media upload validation, processing, thumbnail generation and safe delivery.** | **MUST** | **Unsupported or unsafe files are rejected; approved files are transcoded and served securely.** |
| **FR-MEDIA-005** | **The system shall require users to confirm that uploaded media is owned by them or that they have the necessary rights.** | **MUST** | **Upload flow contains rights confirmation and policy enforcement.** |
| **FR-MEDIA-006** | **The system shall not provide unauthorized downloading of third-party videos from external platforms.** | **MUST** | **No feature scrapes or downloads external videos absent explicit authorized rights and platform permission.** |
| **FR-MEDIA-007** | **The system shall support external links or authorized embeds where permitted by the source platform.** | **COULD** | **External content uses supported embed/link mechanisms and respects source restrictions.** |
| **FR-MEDIA-008** | **The system shall moderate public promotional media and provide a report mechanism.** | **MUST** | **Reported content enters moderation workflow; removed content is no longer public.** |
| ***(v0.2)* FR-MEDIA-009** | **A post shall carry one or more placements chosen by the vendor: community (Updates and the store's Posts tab), reels (the full-screen Reels feed) and status (the 24-hour status rail).** *(Implemented · DEC-0030 · FR-0151)* | **SHOULD** | **"Share a photo" defaults to reels and community; "Post a status" publishes to status only.** |
| ***(v0.2)* FR-MEDIA-010** | **Media shall be uploaded to Cloudinary with signed uploads and verified by the API before use; credentials stay server-side.** *(Implemented · DEC-0016, DEC-0037 · FR-0182, FR-0183)* | **MUST** | **A missing or over-long asset is rejected; the measured video duration is checked against the limit.** |

## 7.7 Contact, WhatsApp and sales outcome tracking

| **ID** | **Requirement** | **Priority** | **Acceptance / verification** |
| --- | --- | --- | --- |
| **FR-WA-001** | **The system shall provide configurable vendor contact links, including WhatsApp click-to-chat where selected by the vendor.** | **MVP** | **Contact link opens the vendor’s configured destination.** |
| **FR-WA-002** | **The system shall record contact-link clicks as a distinct analytics event.** | **MVP** | **A click is counted once according to defined deduplication rules and is not labelled a sale.** |
| **FR-WA-003** | **The system shall allow vendors to manually record an inquiry outcome such as new, in discussion, sale confirmed, not sold or unknown.** | **SHOULD** | **Vendor can create/update an inquiry record and select a controlled status.** |
| **FR-WA-004** | **The system shall distinguish a contact click, an inquiry, purchase intention and vendor-confirmed sale.** | **MUST** | **Dashboards display separate metrics and definitions.** |
| **FR-WA-005** | **The system may integrate with the authorized WhatsApp Business Platform / Cloud API when the vendor opts in and completes required authorization.** | **Later** | **Only authorized connected-account events and data are ingested.** |
| **FR-WA-006** | **The system shall not access a vendor’s private WhatsApp conversations merely because a click-to-chat link was used.** | **MUST** | **No unsupported private-chat access is implemented or implied.** |
| **FR-WA-007** | **AI shall not silently convert inferred intent into a confirmed sale.** | **MUST** | **AI classifications remain suggested/uncertain until vendor confirmation or approved evidence.** |
| **FR-WA-008** | **The system shall allow a vendor to disconnect an optional messaging integration and manage data permissions.** | **Later** | **Disconnect revokes future ingestion and triggers defined retention handling.** |
| **FR-WA-009** | **The system shall minimize retained conversation content and prefer metadata or extracted fields when possible.** | **MUST** | **Data capture and retention are documented and configurable.** |

## 7.8 AI marketing studio

| **ID** | **Requirement** | **Priority** | **Acceptance / verification** |
| --- | --- | --- | --- |
| **FR-AI-001** | **The system shall provide an optional AI marketing workspace for vendors.** | **Later** | **Eligible vendor can open the workspace subject to plan, credit and policy rules.** |
| **FR-AI-002** | **The system shall allow a vendor to supply product information and authorized product images as input to marketing generation.** | **Later** | **Generation request is tied to an owned product or vendor-supplied content.** |
| **FR-AI-003** | **The system shall support AI-generated promotional scripts, product descriptions, captions and campaign text.** | **Later** | **Output can be previewed, edited and saved before publication.** |
| **FR-AI-004** | **The system shall support creation of promotional posters or other static marketing assets.** | **Later** | **Generated asset is available for review and export subject to usage limits.** |
| **FR-AI-005** | **The system shall support optional AI voiceover and human-like synthetic presenter videos.** | **Later** | **Video generation supports configured languages/templates and produces a reviewable output.** |
| **FR-AI-006** | **The system shall disclose synthetic media where required by policy, law or product trust standards.** | **MUST** | **Generated media carries required disclosure or metadata.** |
| **FR-AI-007** | **The system shall require appropriate rights for any likeness, voice or branded input used in AI generation.** | **MUST** | **Unauthorized impersonation or rights-infringing generation is blocked or escalated.** |
| **FR-AI-008** | **The system shall track generation requests, output status, credits consumed and estimated provider cost.** | **MUST** | **Each generation has an auditable job and usage record.** |
| **FR-AI-009** | **The system shall apply quotas, credit limits, retries and failure refunds according to configurable rules.** | **SHOULD** | **Failed jobs do not silently consume credits contrary to plan policy.** |
| **FR-AI-010** | **The system shall allow vendors to export generated assets for authorized external marketing use.** | **SHOULD** | **Exported media meets configured quality and rights restrictions.** |

## 7.9 Vendor education, certification and business verification

| **ID** | **Requirement** | **Priority** | **Acceptance / verification** |
| --- | --- | --- | --- |
| **FR-EDU-001** | **The system shall provide structured vendor learning content covering digital business and platform use.** | **Later** | **Admin can publish courses and vendors can enrol.** |
| **FR-EDU-002** | **The system shall support lessons, learning progress and course completion status.** | **Later** | **Progress is saved and resumes across sessions.** |
| **FR-EDU-003** | **The system shall support assessments or quizzes for eligible courses.** | **Later** | **Assessment results are stored and completion rules enforced.** |
| **FR-EDU-004** | **The system shall issue a training certificate only after defined completion criteria are met.** | **Later** | **Certificate is linked to learner, course, issue date and verification code.** |
| **FR-EDU-005** | **The system shall provide a way to verify the authenticity/status of a platform-issued training certificate.** | **Later** | **A public or controlled verification page validates certificate ID/status.** |
| **FR-EDU-006** | **The system shall manage business identity verification separately from education certificates.** | **MUST** | **A training certificate never changes business verification status.** |
| **FR-EDU-007** | **The system shall support configurable verification evidence, review status and expiry/re-verification rules.** *(v0.2: two levels — basic, free; enhanced by shop visit, paid yearly — MP; see FR-BILL-012)* | **Later** | **Admin can approve, reject or request further evidence with an audit trail.** |

## 7.10 Subscriptions, listing capacity and promotions

*(v0.2)* FR-BILL-009 to FR-BILL-020 implement the Monetization Plan (§5.2). Their values are **Proposed (to test)** and must be configurable (BR-032). *(v0.2.3: the product owner's brief of 2 Jan 2027 replaces the free Starter tier with a 30-day free trial of ~~50~~ 10 products (v0.2.4, DEC-0068), after which the store is hidden until the vendor pays (DEC-0067). FR-BILL-001, -003, -005, -009, -010, -011, -013, -015 and -016 are built; FR-BILL-014's cash recording, FR-BILL-012 and FR-BILL-017 onwards are not.)*

| **ID** | **Requirement** | **Priority** | **Acceptance / verification** |
| --- | --- | --- | --- |
| **FR-BILL-001** | **The system shall support configurable vendor plans and entitlements.** *(v0.2.3: Implemented as store plans — trial, Growth, Business — edited by the Super Admin in the portal, DEC-0067 · FR-0240)* | **MVP foundation** | **Admin can configure product capacity and enabled features.** |
| **FR-BILL-002** | **The system shall support a free pilot entitlement without requiring payment before pilot participation.** *(v0.2.3: Superseded by the 30-day free trial, DEC-0067 · FR-0236)* | **MVP** | **Pilot vendors can publish within configured pilot limits.** |
| **FR-BILL-003** | **The system shall enforce product listing capacity based on the vendor’s active entitlement.** *(v0.2.3: Implemented from the store plan plus extra spaces, DEC-0067 · FR-0242)* | **MVP** | **Capacity limits are enforced on create/publish operations.** |
| **FR-BILL-004** | **The system shall support future paid subscription activation, upgrades, renewals, cancellations and expiry.** *(v0.2.3: activation, upgrades, renewals and expiry Implemented, audited; plans do not renew by themselves, so there is nothing to cancel; DEC-0067 · FR-0239)* | **Later** | **Status transitions and entitlement changes are auditable.** |
| **FR-BILL-005** | **The system shall keep vendor subscription payments separate from customer-to-vendor goods transactions.** *(v0.2.3: Implemented: `billing_payments` holds only payments to SiMBBiZ through Fapshi, DEC-0067 · FR-0245)* | **MUST** | **Billing records are only for platform products/services.** |
| **FR-BILL-006** | **The system shall support optional premium storefront and analytics entitlements.** | **Later** | **Feature access follows configured plan/entitlement rules.** |
| **FR-BILL-007** | **The system shall support clearly labelled featured products, featured stores and sponsored placements.** *(v0.2: first form is the boost, FR-BILL-011)* | **Later** | **Paid promotion is labelled and campaign period/budget/status is managed.** |
| **FR-BILL-008** | **The system shall support AI marketing credits or packages if AI generation is monetized.** *(v0.2: not in the Monetization Plan; no price set)* | **Later** | **Credits are debited/refunded according to job status and policy.** |
| ***(v0.2)* FR-BILL-009** | **The system shall offer three vendor plans — Starter (free), Growth and Business — each defining a monthly price, product spaces, reel length, reels per month, analytics level and extras (§5.2.1).** *(Proposed · MP §Plans · FR-0218. v0.2.3: Superseded in part by DEC-0067 — no free Starter tier; a new vendor starts a 30-day free trial with ~~50~~ 10 products (v0.2.4, DEC-0068), then chooses Growth or Business. Implemented with the plan's Growth and Business values; analytics levels and extras not differentiated yet, OD-028.)* | **SHOULD** | **Admin can change every value without a code change; ~~a new vendor starts on Starter without paying~~ a new vendor starts the free trial without paying.** |
| ***(v0.2)* FR-BILL-010** | **The system shall sell extra product spaces one at a time per month, and show a vendor buying many extra spaces when Growth would cost less.** *(Proposed · MP §Add-ons, §Why vendors would pay · FR-0219. v0.2.3: Implemented — 200 FCFA a space for 30 days on a paid plan, DEC-0067 · FR-0242; the "Growth would cost less" comparison is not built.)* | **SHOULD** | **Extra spaces raise the listing limit for the paid period; the comparison appears when extras cost more than the next plan.** |
| ***(v0.2)* FR-BILL-011** | **The system shall let a vendor boost a post or product for 3 or 7 days; a boosted item is labelled "Sponsored" and the boost ends by itself.** *(Proposed · MP §Add-ons · FR-0220. v0.2.2: the boost itself is built, switched on by staff until payment exists; paid boosts will be read-only to staff, FR-DISC-017. ~~The label currently shows in the pipeline feeds only, DEC-0066.~~ v0.2.4: the label shows everywhere the item appears while its boost is live (DEC-0068). v0.2.3: vendors buy boosts — 500 FCFA for 3 days, 1,000 for 7 — for their product, store or reel, DEC-0067 · FR-0244.)* | **SHOULD** | **Boosted items carry the label everywhere they appear; the boost stops at its end time; organic ranking is unchanged for other items.** |
| ***(v0.2)* FR-BILL-012** | **The system shall keep basic verification (phone, ID, business details) free and offer enhanced verification (shop visit) as a yearly paid add-on, each shown distinctly.** *(Proposed · MP §Add-ons · FR-0221)* | **SHOULD** | **Enhanced status expires after a year unless renewed; neither status changes training certificates.** |
| ***(v0.2)* FR-BILL-013** | **The system shall let vendors pay for Growth or Business weekly or monthly, show both side by side with "Pay monthly and save", and remind the vendor before the paid period ends.** *(Proposed · MP §Weekly payment option · FR-0222. v0.2.3: Implemented with in-app reminders 7, 3 and 1 days before the end, DEC-0067 · FR-0240, FR-0249.)* | **SHOULD** | **The weekly option is shown only for Growth and Business; the reminder is sent before the week ends.** |
| ***(v0.2)* FR-BILL-014** | **The system shall accept vendor payments by Mobile Money and let authorized staff record cash payments at the cash amounts (800 and 1,800 a week).** *(Proposed · MP §Weekly payment option · FR-0223. v0.2.3: Mobile Money through Fapshi Implemented — server-confirmed, idempotent, reconciled and audited, DEC-0067 · FR-0245; recording cash payments is not built.)* | **SHOULD** | **Payments are idempotent, reconciled and audited; a cash record names the staff member who took it.** |
| ***(v0.2)* FR-BILL-015** | **When a plan or extra spaces are not renewed, the system shall hide the products above the remaining allowance instead of deleting them, and show them again when the vendor renews.** *(Proposed · MP §Weekly payment option · FR-0224. v0.2.3: Implemented, DEC-0067 · FR-0238, FR-0242 — with no plan at all the whole store is hidden; above the allowance the most recently published products pause and return oldest first.)* | **SHOULD** | **No product is deleted on lapse; hidden products are not public; renewal restores them.** |
| ***(v0.2)* FR-BILL-016** | **The system shall enforce reel length and reels per month from the vendor's plan (Starter 30 s / 8, Growth 2 min / 30, Business 3 min / 60).** *(Proposed · MP §Plans · FR-0225. v0.2.3: Implemented — trial 30 s / 8, Growth 2 min / 30, Business 3 min / 60, checked when a reel is shared, DEC-0067 · FR-0243)* | **SHOULD** | **A longer reel or one over the monthly count is refused with the limit and the upgrade option; the 30-second limit (DEC-0037) becomes the trial value.** |
| ***(v0.2)* FR-BILL-017** | **The system shall give vendor analytics by plan level: basic counts (Starter), views and enquiries (Growth), detailed (Business).** *(Proposed · MP §Plans · FR-0226; level contents Open, OD-028)* | **SHOULD** | **Each level shows only its metrics; every vendor still sees enough to judge value (proof first).** |
| ***(v0.2)* FR-BILL-018** | **The system shall enable store customisation on Growth and Business, and staff accounts on Business.** *(Proposed · MP §Plans · FR-0227)* | **COULD** | **The features turn on and off with the plan; staff act only within the owner's store (FR-STORE-010).** |
| ***(v0.2)* FR-BILL-019** | **The system shall measure the four-week weekly-payment test: how many start weekly, how many pay again in weeks 2, 3 and 4, money left after transaction fees, and whether monthly buyers switch to weekly.** *(Proposed · MP §Four-week test · FR-0228)* | **SHOULD** | **The admin portal shows the four measures for the test group.** |
| ***(v0.2)* FR-BILL-020** | **The system shall show each vendor their views and enquiries before offering a boost or upgrade, and notify them when buyers respond to their posts.** *(Proposed · MP §Why vendors would pay · FR-0229)* | **SHOULD** | **Upgrade and boost offers appear next to the vendor's own results; notifications follow preferences (FR-NOT-002).** |

## 7.11 Notifications and communication

| **ID** | **Requirement** | **Priority** | **Acceptance / verification** |
| --- | --- | --- | --- |
| **FR-NOT-001** | **The system shall provide in-app notifications for relevant account, store and social activity.** | **SHOULD** | **Notifications are created from defined events and can be marked read.** |
| **FR-NOT-002** | **The system shall allow users to configure notification preferences by supported channel and category.** | **SHOULD** | **Disabled categories/channels are not sent, except essential security notices.** |
| **FR-NOT-003** | **The system shall support email, web push or other channels through configurable providers.** | **Later** | **Provider failures are logged and retried according to policy.** |
| **FR-NOT-004** | **The system shall avoid sending duplicate notifications for the same event and recipient within configured rules.** | **SHOULD** | **Deduplication keys prevent duplicate delivery.** |

## 7.12 Administration, moderation and support

| **ID** | **Requirement** | **Priority** | **Acceptance / verification** |
| --- | --- | --- | --- |
| **FR-ADM-001** | **The system shall provide a protected administration portal.** *(v0.2: Implemented as a separate app for Super Admin and Admin, sign-in only, DEC-0040 · FR-0192, FR-0195–FR-0197)* | **MVP** | **Only authorized admin accounts can access administrative functions.** |
| **FR-ADM-002** | **The system shall allow authorized administrators to manage users, vendor profiles, stores and product categories.** | **MVP** | **Admin actions are permission-checked and audited.** |
| **FR-ADM-003** | **The system shall provide a moderation queue for reported stores, products, comments, reviews and media.** | **MVP** | **Reports can be assigned, investigated, resolved or escalated.** |
| **FR-ADM-004** | **The system shall support vendor verification workflows and display verification status distinctly from training status.** | **Later** | **Verification outcome and certificate status are separate data fields.** |
| **FR-ADM-005** | **The system shall support warnings, content removal, temporary suspension and permanent suspension with reasons and audit history.** | **MUST** | **Enforcement actions are permission-controlled, recorded and reflected in public visibility.** |
| **FR-ADM-006** | **The system shall provide support tickets or structured customer/vendor support requests.** | **SHOULD** | **Ticket has owner, category, status, priority and communication history.** |
| **FR-ADM-007** | **The system shall provide audit logs for critical administrator and vendor actions.** | **MUST** | **Logs capture actor, action, target, timestamp and relevant change metadata.** |
| **FR-ADM-008** | **The system shall support configurable platform settings such as categories, plans, listing limits and content policies.** | **SHOULD** | **Authorized changes take effect without source-code edits where practical.** |
| **FR-ADM-009** | **The system shall support moderation appeal or review of material enforcement decisions.** | **SHOULD** | **Appeal is recorded and decided by an appropriately authorized reviewer.** |
| ***(v0.2)* FR-ADM-010** | **Portal staff shall sign in with email and password; an authenticator app is optional and, once set up, required at every sign-in.** *(Implemented · DEC-0046 · NFR-0084; conflicts with NFR-SEC-003, see §14)* | **MUST** | **`ADMIN_MFA_REQUIRED=true` makes the authenticator mandatory again.** |
| ***(v0.2)* FR-ADM-011** | **Admins and the Super Admin shall delete accounts, staff, stores, media and categories from the portal, one or several at a time, with a reason.** *(Implemented · DEC-0054, DEC-0055 · FR-0207, FR-0208)* | **MUST** | **Long press or Select starts selection; items that cannot be deleted are listed as skipped; every deletion is audited.** |
| ***(v0.2)* FR-ADM-012** | **Bulk delete shall offer "Select page (N)" and "Select all {total}" across every page that matches the list's search and filters.** *(Implemented · DEC-0060 · FR-0215)* | **SHOULD** | **The server refuses with 409 SELECTION_CHANGED when more items match than were shown, and above 5,000 items.** |
| ***(v0.2)* FR-ADM-013** | **Reports shall be deletable from the portal, several at a time or all, as a soft delete with a reason.** *(Implemented · DEC-0061 · FR-0216)* | **SHOULD** | **Deleted reports leave the list, counts and queue badge; the reported content is unchanged.** |
| ***(v0.2)* FR-ADM-014** | **The portal shall count and list only live accounts and items that still exist.** *(Implemented · DEC-0062 · FR-0217)* | **MUST** | **Contact clicks count only live stores; the reports trend counts only reports that are not deleted; the audit and security logs are kept.** |

## 7.13 Analytics and platform intelligence

| **ID** | **Requirement** | **Priority** | **Acceptance / verification** |
| --- | --- | --- | --- |
| **FR-AN-001** | **The system shall collect defined platform events for product, vendor, customer and operational analytics.** | **MVP** | **Events follow a versioned schema and include timestamp, actor/anonymous session and relevant target.** |
| **FR-AN-002** | **The system shall provide vendors with views, engagement, follower, share and contact-click analytics for their own store and products.** | **MVP** | **Vendor can access only metrics for owned store hierarchy.** |
| **FR-AN-003** | **The system shall distinguish raw events, derived metrics, inferred classifications and vendor-confirmed outcomes.** | **MUST** | **Dashboard labels and data models make the distinction explicit.** |
| **FR-AN-004** | **The system shall provide administrators with aggregated platform analytics.** | **SHOULD** | **Admin reports cover adoption, engagement, content, search demand, complaints and platform quality.** |
| **FR-AN-005** | **The system shall identify searches with no or weak results to reveal potential product supply gaps.** | **Later** | **No-result search trends are aggregated and privacy-protected.** |
| **FR-AN-006** | **The system may provide AI-generated summaries and recommendations from approved aggregated analytics.** | **Later** | **Recommendations cite the underlying metrics and remain advisory.** |
| **FR-AN-007** | **The system shall not expose one vendor’s non-public analytics or customer personal data to another vendor.** | **MUST** | **Cross-vendor reports are aggregated or access-controlled.** |
| **FR-AN-008** | **The system shall support configurable data retention and analytics event anonymization/pseudonymization.** | **MUST** | **Retention jobs and access controls can be verified.** |
| **FR-AN-009** | **The system shall measure feature usage and funnel drop-off to inform product improvement.** | **SHOULD** | **Events capture relevant steps without collecting unnecessary sensitive content.** |
| ***(v0.2)* FR-AN-010** | **Vendors shall see a Studio insights dashboard for the stores they own.** *(Implemented · DEC-0035 · FR-0180, FR-0181; real follower-source tracking Deferred)* | **SHOULD** | **Figures cover only the vendor's own stores.** |
| ***(v0.2)* FR-AN-011** | **The admin portal shall track the Monetization Plan's measures: registrations against the quarterly targets, the share of vendors on each plan, boosts and extra spaces sold, revenue per quarter, and revenue per registered vendor per month.** *(Proposed · MP §Three scenarios · FR-0230)* | **SHOULD** | **Each measure can be compared with the worst, average and best scenario values.** |

## 7.14 PWA, accessibility and platform experience

| **ID** | **Requirement** | **Priority** | **Acceptance / verification** |
| --- | --- | --- | --- |
| **FR-PWA-001** | **The system shall provide responsive interfaces for phone, tablet and desktop/laptop form factors.** | **MVP** | **Core workflows render and remain usable across defined viewport tests.** |
| **FR-PWA-002** | **The system shall be installable as a Progressive Web App on supported browsers and operating systems.** | **MVP** | **Installability criteria and app manifest/service worker are met where supported.** |
| **FR-PWA-003** | **The PWA shall cache the application shell and selected static assets for faster repeat access.** | **SHOULD** | **Cached shell loads when offline, with clear connectivity state.** |
| **FR-PWA-004** | **The system shall not imply that offline users can complete network-dependent actions.** | **MUST** | **Publishing, reviews, messaging and account changes require network and show recoverable errors.** |
| **FR-PWA-005** | **The system shall provide accessible labels, keyboard navigation, sufficient contrast and meaningful error messages.** | **SHOULD** | **Accessibility review finds no critical blocker in core user journeys.** |
| **FR-PWA-006** | **The system shall support localization-ready text, date, number and currency formatting.** *(v0.2: English and French at launch, DEC-0020)* | **SHOULD** | **New languages and locales can be added without redesigning the data model.** |
| ***(v0.2)* FR-PWA-007** | **Layouts shall reflow by screen: bottom navigation with a centred Create button on phones (under 768 px), an icon rail on tablets, a labelled, collapsible sidebar on desktops (1200 px and wider); tablets and desktops render at 95%.** *(Implemented · DEC-0027, DEC-0039, DEC-0045 · NFR-0062, FR-0190, NFR-0083)* | **MUST** | **No phone-frame look on desktop; the sidebar choice is remembered on the device.** |
| ***(v0.2)* FR-PWA-008** | **People shall choose an appearance theme that applies everywhere, including Vendor Studio; themes include Fox Bright and Clarity Light and Dark.** *(Implemented · DEC-0031, DEC-0035, DEC-0039 · FR-0166, FR-0189)* | **SHOULD** | **The theme is applied before first paint; every text colour meets 4.5:1 on its background.** |
| ***(v0.2)* FR-PWA-009** | **The visual system shall follow the confirmed design decisions: purple only for a view's primary action, light glassmorphism with transparent borders, Google Sans, Material Symbols icons, and a Material 3 look in the admin portal.** *(Implemented · DEC-0026, DEC-0044, DEC-0050, DEC-0039, DEC-0049 · NFR-0061, NFR-0082, NFR-0088, NFR-0081, FR-0203)* | **SHOULD** | **Fallbacks apply without blur support, under reduced transparency or motion, and in forced-colours mode.** |

## 7.15 Customer support and platform policy

| **ID** | **Requirement** | **Priority** | **Acceptance / verification** |
| --- | --- | --- | --- |
| **FR-SUP-001** | **The system shall publish terms, privacy information, content rules and a clear explanation of the platform’s transaction boundary.** | **MUST** | **Users can access current policy documents from public and account areas.** |
| **FR-SUP-002** | **The system shall provide mechanisms for customers and vendors to report suspicious stores, products or behaviour.** | **MVP** | **A report can be submitted and tracked internally.** |
| **FR-SUP-003** | **The system shall provide a support contact or support request route.** | **MVP** | **A user can submit a support issue and receive acknowledgement.** |
| **FR-SUP-004** | **The system shall provide notices that product transactions are arranged directly between customer and vendor and that the platform does not manage delivery in the initial scope.** | **MUST** | **Notices appear at appropriate decision points and are accessible from terms/help pages.** |

# 8. User Stories and Acceptance Criteria

The stories below express representative user goals. The functional requirements remain the authoritative system-level requirements; stories should be linked to one or more requirement IDs in the delivery backlog.

| **Story ID** | **User story** | **Acceptance criteria** |
| --- | --- | --- |
| **US-001** | **As a visitor, I want to browse products without registering so that I can discover goods with minimal friction.** | **Given I am signed out, when I open a public product or store page, then the content is visible without mandatory signup.** |
| **US-002** | **As a visitor, I want to search for products so that I can find goods relevant to my needs.** | **Given public products exist, when I search by a product term, then relevant published results are returned; when none match, a clear empty state is shown.** |
| **US-003** | **As a user, I want to create one account so that I can interact across the platform without separate customer/vendor accounts.** | **Given I complete valid registration, when the account is created, then I can sign in and later apply for vendor onboarding using the same identity.** |
| **US-004** | **As a registered user, I want to follow a store so that I can keep up with its products and updates.** | **Given I am authenticated, when I follow a store, then the follow is saved once and the store appears in my followed list.** |
| **US-005** | **As a user, I want to like, comment on and save products or posts so that I can engage with content.** | **Given I am authenticated and the target is active, when I perform the action, then it is recorded against my account and can be reversed where applicable.** |
| **US-006** | **As a customer, I want to contact a vendor through WhatsApp so that I can ask about a product directly.** | **Given a vendor has configured a valid WhatsApp link, when I choose Contact Vendor, then the correct destination opens and the platform records only a contact-click event.** |
| **US-007** | **As a user, I want to review a product separately from a store so that my feedback is attached to the right subject.** | **Given I am authenticated, when I submit a product review, then it is stored against that product and does not change the store review record.** |
| **US-008** | **As a vendor, I want to become a vendor using my existing account so that I do not need a second login.** | **Given I am signed in, when I complete vendor onboarding, then my existing user gains vendor capabilities.** |
| **US-009** | **As a vendor, I want one main store with multiple sub-stores so that I can organize different product departments.** | **Given my main store exists, when I create a sub-store, then it is linked to my vendor and main store and appears in the hierarchy.** |
| **US-010** | **As a vendor, I want to publish product listings so that customers can discover my goods.** | **Given my store is active and my listing is valid, when I publish a product, then it becomes publicly visible subject to moderation and entitlement rules.** |
| **US-011** | **As a vendor, I want to define category-specific product specifications so that my listings contain relevant information.** | **Given I select Phones, then phone attributes are shown; given I select Clothing, then clothing attributes are shown; invalid values cannot be published.** |
| **US-012** | **As a vendor, I want to set product availability so that customers are not misled about stock status.** | **Given a product is published, when I change its availability, then the public product page reflects the new status.** |
| **US-013** | **As a vendor, I want to view product and store analytics so that I can understand customer interest.** | **Given I own the store, when I open analytics, then I see authorized views, follows, engagement and contact clicks for my store hierarchy.** |
| **US-014** | **As a vendor, I want to record inquiry outcomes so that I can estimate how many contacts resulted in sales.** | **Given I have an inquiry record, when I update its outcome, then the dashboard separates vendor-confirmed sales from clicks and unconfirmed inquiries.** |
| **US-015** | **As a vendor, I want to publish a product demonstration video so that customers can see the product in use.** | **Given I upload authorized media that passes validation and moderation, when it is published, then customers can view it and navigate to the tagged product.** |
| **US-016** | **As a vendor, I want optional AI marketing content so that I can promote products without advanced editing skills.** | **Given I have available credits and authorized product inputs, when I request a generation, then I can preview, edit and approve the generated result before publishing or exporting.** |
| **US-017** | **As a vendor, I want to complete training so that I can improve my digital business skills.** | **Given a course is published, when I complete required lessons and assessments, then progress is recorded and certificate eligibility is evaluated.** |
| **US-018** | **As a customer, I want to see whether a business is verified so that I can interpret its trust status.** | **Given a store has completed the separate verification process, then its verified status is displayed distinctly from training certificates.** |
| **US-019** | **As an administrator, I want to review reported products so that harmful or prohibited listings can be addressed.** | **Given a report is submitted, when a moderator opens the queue, then the case shows target, reason, evidence and available actions.** |
| **US-020** | **As an administrator, I want aggregated analytics and AI summaries so that I can identify trends and product gaps.** | **Given sufficient permitted analytics exist, when I request a report, then the system shows aggregated metrics and clearly labels AI-generated suggestions as advisory.** |
| **US-021** | **As an administrator, I want to configure listing limits so that the commercial model can change without code changes.** | **Given I have permission, when I update a plan entitlement, then the new limit is applied according to effective-date rules.** |
| **US-022** | **As a vendor, I want to participate in a free pilot so that I can experience value before deciding whether to pay.** | **Given my account is in the approved pilot cohort, then the configured pilot entitlement is applied without requiring payment.** |
| **US-023** | **As a visitor, I want a responsive site on my phone and laptop so that product discovery works on different devices.** | **Given I access the platform on supported viewport sizes, then navigation, product pages and contact actions remain usable.** |
| **US-024** | **As a user, I want to report a suspicious vendor or product so that the platform can investigate it.** | **Given I submit a report with a reason, then the report is acknowledged and enters the moderation queue.** |
| **US-025** | **As a vendor, I want to share my store URL so that I can bring my existing audience to my storefront.** | **Given my store is public, when I copy or share its URL, then the link opens my public store page.** |

# 9. Core Workflows and Use Cases

## UC-01: Anonymous product discovery

Visitor opens home/discovery page → browses categories or searches → opens product details → views vendor/store information → optionally opens vendor contact link → platform records anonymous or session-based discovery/contact events within privacy rules.

## UC-02: Account creation and social engagement

Visitor chooses an account-bound action → registration/sign-in is requested → user authenticates → performs follow/like/comment/save/review → action is stored and relevant notification/event is emitted.

## UC-03: Become a vendor

Registered user opens vendor onboarding → submits vendor/business details → platform validates required fields and policy acknowledgements → vendor profile is created as pending/active according to verification policy → vendor creates one main store.

## UC-04: Create main store and sub-stores

Vendor completes main-store profile → system assigns canonical URL → vendor creates named sub-stores/departments → products can be organized under the main store or its sub-stores → public storefront aggregates relevant information.

## UC-05: Publish physical product

Vendor selects store and category → enters name, description, price/currency, dynamic attributes and availability → uploads media → system validates entitlement, required attributes, media safety and listing policy → product is published or queued for moderation.

## UC-06: Contact vendor and record outcome

Customer opens product → selects contact action → click event is recorded → WhatsApp or another configured channel opens outside the platform → vendor may manually record inquiry and outcome → confirmed sales are reported separately from clicks.

## UC-07: Review and moderation

Authenticated user submits product/store review → review is stored as pending/visible according to moderation policy → users may report it → moderator reviews evidence and applies action → audit record is created.

## UC-08: Authorized WhatsApp integration (later)

Vendor requests connection → consent and provider authorization are completed → webhook endpoint validates provider signature → allowed events are stored/minimized → AI may classify relevant information → vendor reviews and confirms status → vendor can revoke connection.

## UC-09: AI marketing generation (later)

Vendor chooses a product → selects output type/template/language → system checks rights, plan and credits → generation job is submitted → provider returns output/status → system scans/validates output → vendor previews/edits/approves → output is published or exported.

## UC-10: Platform moderation

User/vendor submits report → moderation case is created → moderator assesses report → action selected (no action, request edit, hide, remove, warn, suspend or escalate) → affected party is notified where appropriate → appeal and audit history are retained.

## UC-11: Platform analytics

Application services emit versioned events → ingestion validates and stores events → aggregation jobs create metrics → vendor dashboard shows owned-store metrics → admin dashboard shows aggregated platform trends → AI summaries may explain patterns without exposing personal or cross-vendor confidential data.

# 10. Data Architecture and Database Decisions

## 10.1 Recommended initial data platform

Recommended baseline: a relational database such as PostgreSQL for transactional records, with JSONB for category-specific product attributes; object storage for images/videos; and a CDN or equivalent delivery layer for media. These are architectural recommendations, not a final provider selection.

## 10.2 Database design principles

- Use stable UUID identifiers for major entities and foreign keys for relational integrity.

- Use normalized relational tables for users, vendors, stores, products, plans, reviews, social relationships, permissions and audit records.

- Use category attribute definitions plus a validated JSONB attributes object for product-specific fields.

- Keep media binaries outside the relational database; store metadata and object-storage keys in database records.

- Use explicit status fields and state-transition rules for products, stores, verification, subscriptions and moderation cases.

- Use UTC timestamps for storage and convert to the user/store locale for display.

- Use soft deletion or archival where business, moderation or audit needs require it; apply retention and deletion policies to personal data.

- Enforce tenant ownership at the service/API layer and reinforce it with database constraints and indexes where appropriate.

- Keep vendor-to-platform billing separate from goods transactions that occur outside the platform.

- Add indexes based on measured query patterns; do not add database complexity solely for hypothetical scale.

## 10.3 Dynamic product attributes decision

| **Approved design direction**<br>Do not create a fixed database column for every possible product specification. Define attributes by category and store each product’s validated category-specific attribute values in a flexible JSONB structure. Example: a phone can have brand, model, RAM and storage; clothing can have size, colour and material. |
| --- |

A category_attribute_definitions table controls the attribute name, data type, required flag, allowed values, unit, display order and whether the attribute can be filtered. The Product service validates product.attributes against those definitions. Frequently used filters may later receive expression indexes or a dedicated search index after real query patterns are measured.

## 10.4 Core storage choices

| **Data type** | **Recommended approach** | **Reason / note** |
| --- | --- | --- |
| **Transactional records** | **PostgreSQL or equivalent relational database.** | **Relationships, constraints, transactions and reporting.** |
| **Flexible specifications** | **JSONB attributes on product record, validated by category definitions.** | **Supports different product types without schema changes for every attribute.** |
| **Images and videos** | **Object storage with metadata records in the database.** | **Efficient media delivery; keeps large binary files out of transactional tables.** |
| **Search** | **Start with relational full-text / indexed search; introduce dedicated search engine when justified.** | **Avoids premature infrastructure while preserving an extraction path.** |
| **Caching** | **Optional Redis or equivalent for sessions, rate limits, queues or hot data.** | **Introduce based on measured need and operational capability.** |
| **Analytics** | **Append-oriented event store/table and aggregated reporting tables or warehouse later.** | **Separates event ingestion and reporting from core transactional workloads.** |
| **Secrets** | **Managed secret store or secure deployment secrets.** | **API tokens and credentials must not be stored in source code.** |

## 10.5 Logical entity inventory

| **Entity** | **Purpose** |
| --- | --- |
| **User** | **Core identity record; one per person.** |
| **UserProfile** | **Profile details and public visibility preferences.** |
| **Role / Permission / UserRole** | **Authorization model for administrative and delegated capabilities.** |
| **VendorProfile** | **Vendor capability, onboarding state and owner user reference.** |
| **Store** | **Main store or sub-store; hierarchical through parent_store_id.** |
| **ProductCategory** | **Hierarchical physical-goods taxonomy.** |
| **CategoryAttributeDefinition** | **Schema/validation definition for category-specific product attributes.** |
| **Product** | **Physical-goods listing associated with a store and category.** |
| **ProductVariant** | **Optional sellable variation such as colour or size.** |
| **MediaAsset** | **Object storage metadata, ownership, moderation and processing status.** |
| **ProductMedia** | **Ordered association between products and media assets.** |
| **ContentPost** | **Promotional or demonstration post associated with a vendor/store and optionally product.** |
| **StoreFollow** | **User-to-store follow relationship.** |
| **ProductLike / PostLike** | **User engagement records for products and posts.** |
| **ProductComment / PostComment** | **Comment records attached to product or post.** |
| **SavedProduct / SavedPost** | **Private saved-item associations.** |
| **ProductReview / StoreReview** | **Separate rating and review records.** |
| **Inquiry** | **Manual or authorized inquiry record and status history.** |
| **SalesOutcome** | **Vendor-confirmed outcome linked to inquiry where applicable.** |
| **WhatsAppIntegration** | **Authorized external account connection and permission state.** |
| **IntegrationEvent** | **Webhook/event receipt and processing status; content minimized.** |
| **Plan / Entitlement / Subscription** | **Commercial plan definitions, vendor entitlements and active subscription state.** *(v0.2: plans, entitlements and vendor_entitlements tables exist. v0.2.3: `vendor_plan_periods` — trial, weekly or monthly periods per vendor — and `billing_payments`, DEC-0067)* |
| ***(v0.2)* ReelView** | **Which reels a signed-in person watched, first and last time; orders their next visit (FR-DISC-014).** |
| ***(v0.2)* Boost** | **A paid 3- or 7-day promotion of a post or product, with start, end and the "Sponsored" label (FR-BILL-011).** *(v0.2.2: table `boosts`; a boost is `granted` by staff or `purchased` by the vendor, for a product, store or reel; DEC-0066)* |
| ***(v0.2)* AddOnPurchase** | **Extra product spaces or enhanced verification bought for a period (FR-BILL-010, FR-BILL-012).** *(v0.2.3: extra spaces in `vendor_extra_spaces`, each linked to its payment, DEC-0067)* |
| **BillingTransaction** | **Vendor-to-platform billing only.** |
| **PromotionCampaign** | **Paid/promotional placement configuration and performance.** |
| **Notification / NotificationPreference** | **User notifications and opt-in preferences.** |
| **Course / Lesson / Assessment** | **Vendor education structure.** |
| **Enrollment / CourseProgress / Certificate** | **Learner progress and proof of course completion.** |
| **BusinessVerification** | **Separate business evidence and approval state.** |
| **Report / ModerationCase / ModerationAction** | **Trust, safety, moderation and appeals.** |
| **AnalyticsEvent / AggregateMetric** | **Raw event records and derived metrics.** |
| **SupportTicket** | **Customer/vendor support request lifecycle.** |
| **AuditLog** | **Immutable or append-only record of critical actions.** |

# 11. Logical Data Model and Relationships

## 11.1 Core relationships and cardinalities

| **Relationship** | **Meaning / rule** |
| --- | --- |
| **User 1 — 0..1 VendorProfile** | **A registered user may never become a vendor or may have one vendor profile.** |
| **VendorProfile 1 — 1 Store (root)** | **A vendor has exactly one main/root store once store setup is complete.** |
| **Store 1 — 0..N Store (children)** | **A main store may contain multiple sub-stores. Sub-stores may not form arbitrary deep trees unless separately approved.** |
| **Store 1 — 0..N Product** | **Each product belongs to one store node; main-store pages may aggregate child-store products.** |
| **ProductCategory 1 — 0..N Product** | **A category may classify many products; each product has one primary category, with optional tags later.** |
| **ProductCategory 1 — 0..N CategoryAttributeDefinition** | **Each category defines zero or more validated product attributes.** |
| **Product 1 — 0..N ProductMedia** | **A product may have multiple ordered media associations.** |
| **MediaAsset 1 — 0..N ProductMedia / ContentPost media** | **A reusable media asset may be associated with approved content according to ownership rules.** |
| **Product 1 — 0..N ProductVariant** | **A product may have multiple variants or none.** |
| **User N — N Store via StoreFollow** | **A user may follow many stores; a store may have many followers.** |
| **User N — N Product via ProductLike** | **A user may like many products; a product may receive many likes.** |
| **User N — N ContentPost via PostLike** | **A user may like many posts; a post may receive many likes.** |
| **User 1 — 0..N ProductReview / StoreReview** | **A user may create reviews subject to eligibility and anti-abuse rules.** |
| **Product 1 — 0..N ProductReview** | **Reviews belong to products; they are distinct from store reviews.** |
| **Store 1 — 0..N StoreReview** | **Reviews belong to a main store or a sub-store according to selected review target.** |
| **VendorProfile 1 — 0..N Inquiry** | **Inquiries are associated with the vendor and relevant store/product when known.** |
| **Inquiry 1 — 0..N SalesOutcomeHistory** | **Outcome changes are recorded; the current outcome is not inferred solely from click events.** |
| **VendorProfile 1 — 0..N Subscription** | **Subscription history is retained; only one active subscription per billing policy unless otherwise configured.** |
| **User 1 — 0..N Notification** | **Notifications are delivered to their target user.** |
| **Course 1 — 0..N Lesson / Assessment** | **A course contains lessons and assessment definitions.** |
| **User 1 — 0..N Enrollment / Certificate** | **Learning activity and certificates are associated with the learner.** |
| **Target entity 1 — 0..N Report / ModerationCase** | **Reports refer to supported content, account or store targets; moderation cases manage review and action.** |
| **User 1 — 0..N AuditLog** | **Actor is recorded for actions initiated by a user or administrator; system actions have system actor identity.** |
| **Event 1 — 0..N AggregateMetric contribution** | **Validated analytics events are aggregated into metrics without granting raw personal event access to unrelated vendors.** |

## 11.2 Textual ERD overview

USER ──0..1── VENDOR_PROFILE ──1── MAIN_STORE ──1:N── SUB_STORE ──1:N── PRODUCT ──N:1── PRODUCT_CATEGORY ──1:N── CATEGORY_ATTRIBUTE_DEFINITION

PRODUCT ──1:N── PRODUCT_MEDIA ──N:1── MEDIA_ASSET; PRODUCT ──1:N── PRODUCT_VARIANT; USER ──N:N── STORE via STORE_FOLLOW; USER ──N:N── PRODUCT via PRODUCT_LIKE; USER ──1:N── PRODUCT_REVIEW / STORE_REVIEW.

VENDOR_PROFILE ──1:N── INQUIRY ──1:N── SALES_OUTCOME_HISTORY; VENDOR_PROFILE ──1:N── SUBSCRIPTION ──N:1── PLAN; USER ──1:N── NOTIFICATION; USER ──1:N── ENROLLMENT ──N:1── COURSE; CONTENT / STORE / PRODUCT ──1:N── REPORT ──1:1 or 1:N── MODERATION_CASE / MODERATION_ACTION.

## 11.3 Key integrity constraints

- Unique account login identifier; unique normalized store slug/public URL.

- Unique root store per vendor profile.

- Product store must belong to the product’s vendor; vendor ownership must be verified on every write.

- Sub-store vendor_id must match its root store vendor_id.

- Only published/approved products and public stores are returned by public discovery endpoints.

- One active like/follow/save relation per user and target.

- Review uniqueness and edit rules are configurable; a recommended starting point is one active review per user per target.

- Product price must be non-negative; currency must be a configured ISO currency code.

- Attribute JSON must pass the selected category definition before publication.

- External integration credentials must be encrypted at rest and access-restricted.

- Billing records must identify the platform product purchased and must not imply a customer purchase of vendor goods.

# 12. API and Integration Requirements

## 12.1 API principles

- Use versioned APIs (for example, /api/v1) and consistent error response shapes.

- Authenticate protected requests and enforce resource ownership on the server.

- Use pagination, filtering and sorting for potentially large lists.

- Use idempotency keys for sensitive repeatable operations such as billing, webhooks and generation requests.

- Validate upload metadata and use signed, time-limited media upload/download URLs where appropriate.

- Document request/response schemas and authorization requirements in an OpenAPI specification.

- Do not expose internal database models directly as public API contracts.

## 12.2 Initial API domain groups

| **API group** | **Example resources/actions** |
| --- | --- |
| **Identity** | **/auth/register, /auth/login, /auth/logout, /users/me, /users/me/preferences** |
| **Vendor and store** | **/vendor/onboarding, /vendors/me, /stores, /stores/{id}/substores, /stores/{slug}** |
| **Catalog** | **/categories, /categories/{id}/attributes, /products, /products/{id}, /products/{id}/availability** |
| **Discovery** | **/search, /discover/products, /discover/stores, /collections/trending** |
| **Social** | **/stores/{id}/follow, /products/{id}/likes, /products/{id}/comments, /products/{id}/reviews** |
| **Content and media** | **/media/uploads, /posts, /posts/{id}, /posts/{id}/publish** |
| **Contact and inquiries** | **/contact-events, /inquiries, /inquiries/{id}/outcome** |
| **Analytics** | **/vendors/me/analytics, /admin/analytics, /events/ingest** |
| **Billing and plans** | **/plans, /subscriptions, /billing/transactions, /promotions** *(v0.2: also boosts and add-ons; none built yet)* |
| **Education** | **/courses, /enrollments, /progress, /certificates/verify/{code}** |
| **Administration** | **/admin/users, /admin/moderation/cases, /admin/categories, /admin/configuration** *(v0.2: also /admin/stores, /admin/staff, /admin/reports/delete and bulk delete with `{ all, filters, expected, reason }`, DEC-0034, DEC-0041, DEC-0060, DEC-0061)* |
| **AI marketing** | **/ai/generations, /ai/generations/{id}, /ai/credits** |

## 12.3 External integrations

| **Integration** | **Purpose** | **Control requirements** |
| --- | --- | --- |
| **WhatsApp click-to-chat** | **Open vendor’s configured contact destination.** | **Track click as a click event only; no claim of private-chat access.** |
| **WhatsApp Business Platform / Cloud API** | **Optional authorized message/event integration.** | **Vendor opt-in, provider authorization, webhook validation, minimal data, revocation and retention policy.** |
| **AI text/media provider** | **Generate marketing content and optionally synthetic presenter video.** | **Provider abstraction, cost controls, rights checks, content review, rate limits and disclosure.** |
| **Object storage / CDN** | **Store and deliver product and promotional media.** | **Access control, signed URLs where appropriate, malware scanning, deletion and lifecycle policies.** |
| **Payment gateway** | **Collect vendor-to-platform fees if paid plans are enabled.** *(v0.2: Mobile Money, MP; v0.2.3: provider Fapshi, DEC-0067; cash Open, OD-027)* | **Idempotent billing, webhook signature verification, reconciliation, refund/chargeback handling.** |
| **Email / push provider** | **Notifications and account communications.** *(v0.2: Brevo email and SMS, DEC-0057)* | **Preference management, retry logic, bounce handling and secure templates.** |
| ***(v0.2)* Google sign-in (Firebase Authentication)** | **Sign up and sign in with Google (DEC-0043).** | **ID token verified by the Firebase Admin SDK; only the SiMBBiZ session is kept; service-account key never committed.** |
| ***(v0.2)* Hosting (Vercel)** | **Serve the web app, the admin portal and the API (DEC-0063).** | **Same-origin `/api/v1/*` rewrites; Preview Deployment Protection stays on because Previews use the Production API.** |

# 13. Analytics and Event Taxonomy

## 13.1 Event model

Analytics events should be versioned and capture only defined information necessary for product, vendor or operational measurement. A typical event envelope includes event_id, event_name, event_version, occurred_at, actor_user_id or anonymous_session_id, target_type, target_id, vendor_id/store_id where appropriate, source_surface and a constrained properties object.

## 13.2 Initial event examples

| **Event** | **Meaning** |
| --- | --- |
| **USER_VIEWED_PRODUCT** | **Customer or visitor viewed a public product.** |
| **USER_VIEWED_STORE** | **Customer or visitor viewed a public store.** |
| **USER_SEARCHED_PRODUCT** | **Search submitted; query handling must follow privacy policy.** |
| **SEARCH_RETURNED_NO_RESULTS** | **Search produced no results; query trends may be aggregated.** |
| **USER_FOLLOWED_STORE** | **Authenticated user followed a store.** |
| **USER_LIKED_PRODUCT** | **Authenticated user liked a product.** |
| **USER_COMMENTED** | **User submitted an eligible comment.** |
| **USER_SAVED_PRODUCT** | **User saved a product.** |
| **USER_SUBMITTED_REVIEW** | **User submitted a store/product review.** |
| **USER_CLICKED_WHATSAPP** | **User clicked a WhatsApp contact link; not a confirmed inquiry or sale.** |
| ***(v0.2)* USER_VIEWED_REEL** | **A reel was on screen for two seconds (DEC-0065).** |
| **VENDOR_CREATED_PRODUCT** | **Vendor created a product record.** |
| **VENDOR_PUBLISHED_PRODUCT** | **Product became publicly available.** |
| **VENDOR_UPDATED_AVAILABILITY** | **Vendor changed availability.** |
| **VENDOR_COMPLETED_TRAINING** | **Vendor completed a course/assessment.** |
| **VENDOR_CONFIRMED_SALE** | **Vendor manually confirmed an outcome.** |
| **VENDOR_PURCHASED_SUBSCRIPTION** | **Vendor paid for a platform subscription or plan.** *(v0.2: records the plan and the period, weekly or monthly)* |
| ***(v0.2)* VENDOR_RENEWED_PLAN** | **A paid period was renewed (needed for the four-week test, FR-BILL-019).** |
| ***(v0.2)* VENDOR_PLAN_LAPSED** | **A paid period ended without renewal; extra products were hidden (FR-BILL-015).** *(v0.2.3: not an analytics event yet; the vendor gets the in-app notice `billing.plan_ended`, DEC-0067)* |
| ***(v0.2)* VENDOR_BOUGHT_BOOST** | **Vendor bought a 3- or 7-day boost.** |
| ***(v0.2)* VENDOR_BOUGHT_EXTRA_SPACE** | **Vendor bought extra product spaces.** |
| **AI_GENERATION_REQUESTED** | **Vendor requested AI content generation.** |
| **AI_GENERATION_COMPLETED** | **AI generation job completed.** |
| **MODERATION_ACTION_TAKEN** | **Moderator took an action.** |

## 13.3 Analytics protections

- Separate anonymous session identifiers from verified user identity where possible.

- Do not store message contents or sensitive personal details in analytics properties.

- Aggregate low-volume reports to reduce re-identification risk.

- Apply access policies so vendors see only their own data and appropriate aggregated benchmarks.

- Document metric definitions (view, click, inquiry, sale, active vendor) so dashboards do not mislead.

- Keep raw events for a defined retention period and retain only the aggregated data needed afterward, subject to policy and law.

# 14. Non-Functional Requirements

The thresholds below are proposed engineering baselines for planning and testing. They are not contractual service-level commitments until the product owner approves the operating budget, hosting design and service objectives.

| **ID** | **Quality attribute** | **Requirement** | **Verification / status** |
| --- | --- | --- | --- |
| **NFR-PERF-001** | **Performance** | **For ordinary read APIs, target p95 response time below 500 ms under the approved pilot load, excluding external provider calls and media transfer.** | **Proposed target; confirm workload.** |
| **NFR-PERF-002** | **Performance** | **Search responses should target p95 below 1 second under the approved pilot load.** | **Proposed target; load test.** |
| **NFR-PERF-003** | **Performance** | **Core public pages should target Largest Contentful Paint (LCP) at or below 2.5 seconds on a representative supported 4G connection where practical.** | **Network-dependent; measure.** |
| **NFR-PERF-004** | **Media** | **Serve responsive image sizes and optimized video variants; do not force full-resolution media on small screens.** | **Verify image/video delivery profiles.** |
| **NFR-AVAIL-001** | **Availability** | **Initial production target: 99.5% monthly availability for core browsing and vendor functions, excluding announced maintenance and defined external outages.** | **Proposed target; approve SLA.** |
| **NFR-REL-001** | **Reliability** | **Critical write operations shall be transactional and protected against duplicate submission where retries are possible.** | **Test idempotency and consistency.** |
| **NFR-REL-002** | **Recovery** | **Initial backup objective: daily database backups, with an initial recovery point objective (RPO) of 24 hours and recovery time objective (RTO) of 8 hours.** | **Proposed; validate cost and operations.** |
| **NFR-SCALE-001** | **Scalability** | **The architecture shall support horizontal scaling of stateless application components and independent scaling of media delivery.** | **Architecture and load-test review.** |
| **NFR-SCALE-002** | **Scalability** | **Initial concurrency, storage and media-volume targets shall be set from pilot telemetry before production capacity commitments.** | **TBD; do not invent capacity.** |
| **NFR-SEC-001** | **Security** | **All external traffic shall use HTTPS/TLS; secrets and integration tokens shall not be stored in source control.** | **Security inspection.** |
| **NFR-SEC-002** | **Security** | **Passwords, if locally managed, shall be hashed with a modern password-hashing algorithm and appropriate parameters; plaintext passwords shall never be stored.** | **Code/configuration review.** |
| **NFR-SEC-003** | **Security** | **Administrative accounts shall use multi-factor authentication where supported and stronger session controls than ordinary browsing.** | **Admin security test.** *(v0.2: conflict — DEC-0046 made the authenticator optional for portal sign-in; stronger sessions are in place, NFR-0084. Production setting Open.)* |
| **NFR-SEC-004** | **Security** | **The system shall enforce server-side authorization and vendor ownership checks on every protected resource operation.** | **Negative authorization tests.** |
| **NFR-SEC-005** | **Security** | **Uploads shall be validated for type and size, scanned or safely processed, and served with appropriate content-type and access controls.** | **Upload security tests.** |
| **NFR-SEC-006** | **Security** | **The system shall apply rate limits and abuse controls to authentication, comments, reviews, reports, uploads and AI generation.** | **Abuse/load tests.** |
| **NFR-PRIV-001** | **Privacy** | **The system shall collect the minimum personal data necessary for stated purposes and provide clear privacy information.** | **Privacy review.** |
| **NFR-PRIV-002** | **Privacy** | **The system shall support data retention, correction, export and deletion workflows as applicable to approved policy and legal requirements.** | **Data lifecycle test.** |
| **NFR-PRIV-003** | **Privacy** | **Vendor analytics shall not reveal personal customer browsing histories or private contact details without a lawful basis and explicit product permission.** | **Access/privacy tests.** |
| **NFR-USE-001** | **Usability** | **Core vendor onboarding and product publishing shall be understandable to users with basic digital skills and provide actionable field-level guidance.** | **Usability test with pilot vendors.** |
| **NFR-USE-002** | **Usability** | **Critical actions shall provide clear success, failure and retry feedback.** | **Functional UX test.** |
| **NFR-ACC-001** | **Accessibility** | **Core user journeys should target WCAG 2.2 AA practices where feasible, including keyboard access, labels and contrast.** | **Accessibility audit.** |
| **NFR-COMP-001** | **Compatibility** | **Core experiences shall be tested on current supported versions of major mobile and desktop browsers.** | **Approved browser matrix.** |
| **NFR-PWA-001** | **PWA** | **The installable web app shall include a valid manifest, service worker and secure context, subject to browser support.** | **PWA installability audit.** |
| **NFR-OBS-001** | **Observability** | **Production services shall emit structured logs, metrics and error traces without logging secrets or unnecessary personal data.** | **Operational review.** |
| **NFR-MAINT-001** | **Maintainability** | **Business rules, category attributes, listing limits and plan entitlements should be configurable without code changes where practical.** | **Admin configuration tests.** |
| **NFR-MAINT-002** | **Maintainability** | **Source code shall be modular, reviewed, linted and covered by automated tests for critical business rules.** | **CI and code review evidence.** |
| **NFR-PORT-001** | **Portability** | **Application components shall be containerized with reproducible builds and environment-specific configuration.** | **Docker build and deployment test.** *(v0.2: Docker is used for local PostgreSQL only, DEC-0022; production runs on Vercel, DEC-0063. Whether containers are still required is Open.)* |
| **NFR-I18N-001** | **Localization** | **The data model and UI shall be localization-ready; final initial languages and translation ownership are to be confirmed.** | **Localization review.** *(v0.2: English and French at launch, DEC-0020; translation ownership Open.)* |
| **NFR-COST-001** | **Cost control** | **AI and media-generation features shall track provider usage and costs and enforce quotas or credits.** | **Cost ledger and limit tests.** |
| **NFR-ETH-001** | **Trust** | **AI-generated media and AI-generated analytical suggestions shall be clearly identified where necessary and shall not be presented as verified facts.** | **Content and product review.** |

# 15. Security, Privacy and Trust

## 15.1 Security controls

- Centralized authentication and authorization, with role/permission checks on every protected action.

- Admin MFA, least-privilege access and periodic permission review.

- Encryption in transit and encryption at rest for sensitive information and integration credentials.

- Secure password hashing or a reputable identity provider; account recovery protections.

- Input validation, output encoding, CSRF protection where applicable, secure cookies and protection against common web vulnerabilities.

- Rate limits, abuse detection, upload scanning and secure media delivery.

- Webhook signature validation, replay protection and idempotent integration processing.

- Backup protection, restore tests, secrets rotation and incident response procedures.

- Append-only audit records for sensitive administrative and business actions.

## 15.2 Privacy design

The platform should define why each data element is collected, who can see it, how long it is retained and how a user can exercise applicable rights. Product analytics should prefer event counts and aggregated trends over collection of message bodies or unnecessary personal information. Exact retention schedules and legal wording require qualified legal review for the intended operating markets.

## 15.3 Trust, verification and reputation

“Verified Business” and “Certified Vendor” are separate statuses. Verified Business is based on a distinct business/identity verification process. Certified Vendor indicates successful completion of an education course or assessment. Neither status guarantees product quality, solvency or fulfilment unless a separately defined assurance program supports that claim.

## 15.4 Platform transaction disclaimer

Public product pages and terms must communicate that customers contact vendors directly, negotiate and transact outside the platform in the initial scope. The platform does not process buyer checkout or manage delivery. This does not remove the need for a report mechanism, fraud response, moderation and clear support boundaries.

## 15.5 AI governance

- Require rights to use uploaded images, voices, likenesses and branded assets.

- Prevent misleading impersonation and clearly label synthetic presenter media where required.

- Require vendor review before AI-generated promotional content is published.

- Keep AI outputs advisory when interpreting customer intent or sales outcomes.

- Monitor cost, failure rate, provider changes and output quality.

- Provide a mechanism to report harmful or misleading generated content.

# 16. Architecture and Deployment Strategy

## 16.1 Architecture direction

The product should be designed with clear domain modules and service boundaries from the beginning. A modular monolith or a small number of independently deployable services is recommended for the first production release. Microservices are an evolution path, not a reason to operate a large distributed system before traffic, team size and operational capability justify it.

## 16.2 Suggested logical modules

| **Module / bounded context** | **Responsibilities** |
| --- | --- |
| **Identity & Access** | **Users, authentication, roles, permissions and sessions.** |
| **Vendor & Store** | **Vendor onboarding, main stores, sub-stores and verification references.** |
| **Catalog** | **Categories, attribute definitions, products, variants and availability.** |
| **Discovery** | **Search, filters, ranking and public catalogue APIs.** |
| **Social & Reviews** | **Follows, likes, comments, saves, product reviews and store reviews.** |
| **Content & Media** | **Posts, video/image processing, storage metadata and moderation state.** |
| **Contact & Messaging Integration** | **WhatsApp links, authorized messaging integration, inquiries and outcomes.** |
| **Subscription & Promotion** | **Plans, entitlements, billing, listing limits and sponsored placement.** *(v0.2: plus weekly and monthly periods, boosts, extra spaces, enhanced verification and lapse handling, MP)* |
| **AI Marketing** | **Generation jobs, templates, credits, provider adapters and disclosure.** |
| **Education & Verification** | **Courses, progress, certificates and separate business verification.** |
| **Analytics & Intelligence** | **Event ingestion, aggregation, vendor analytics and admin insights.** |
| **Administration & Support** | **Moderation, reports, support tickets, policy/configuration and audit.** |

## 16.3 Deployment evolution

| **Stage** | **Deployment approach** | **Exit / evolution trigger** |
| --- | --- | --- |
| **Development** | **Docker-based local development; reproducible environment configuration; automated tests.** *(v0.2: TypeScript, Express and React + Vite in npm workspaces, DEC-0021, DEC-0022)* | **Core domain boundaries and CI/CD established.** |
| **Initial pilot / production** | **Modular monolith or a small number of services; Docker Compose or equivalent; managed database/object storage where practical; reverse proxy, TLS, backups and monitoring.** *(v0.2: Vercel for the web app, the admin portal and the API, DEC-0063)* | **Measured scale, reliability or team boundaries justify extraction.** |
| **Growth** | **Extract high-load or independently owned modules; introduce asynchronous messaging where needed; formalize service APIs, observability and service-to-service security.** | **Independent deployment/scaling provides measurable benefit.** |
| **Scale** | **Consider Kubernetes or another orchestrator when operational readiness, workload and availability requirements justify it.** | **Capacity planning, autoscaling and multi-service operations are proven necessary.** |

## 16.4 Microservice and data ownership rules

- A service that is extracted should own its data and expose it through APIs or events.

- Other services must not directly modify that service’s tables.

- Cross-service workflows should use explicit APIs, events and compensating actions where distributed transactions are not available.

- Use a transactional outbox or equivalent reliable event publication pattern for important domain events when required.

- Apply tracing/correlation IDs across synchronous and asynchronous workflows.

- Do not introduce Kubernetes until the team can operate deployments, networking, secrets, observability, backup and incident response reliably.

## 16.5 Media and AI workload separation

Media processing and AI generation are asynchronous workloads. They should run through a job queue or equivalent worker mechanism, report progress/status to the user, enforce quotas and retry safely. Core browsing and catalogue APIs should not block while a video or AI asset is being generated.

# 17. Testing and Acceptance Strategy

## 17.1 Test levels

| **Test level** | **Coverage** |
| --- | --- |
| **Unit tests** | **Business rules, validation, category attributes, entitlement calculation, ranking utilities and state transitions.** |
| **Integration tests** | **Database constraints, object storage, notification provider adapters, webhooks and billing callbacks.** |
| **API tests** | **Authentication, authorization, ownership enforcement, validation, pagination, idempotency and error handling.** |
| **End-to-end tests** | **Browse → search → product view → contact; registration → vendor onboarding → store → product publication; follow/like/review; moderation.** |
| **Security tests** | **Access control, injection, upload safety, rate limiting, session security, webhook integrity and secrets handling.** |
| **Performance tests** | **Core API, search, media delivery, product catalogue reads and pilot concurrency after load profile is defined.** |
| **PWA / compatibility tests** | **Installation, responsive layouts, offline shell, browser matrix and device-specific behaviour.** |
| **User acceptance tests** | **Pilot vendors validate onboarding, product upload, store management, analytics clarity and feedback workflows.** |

## 17.2 Pilot acceptance gates

- Pilot vendors can register and complete vendor onboarding using one account.

- Each vendor can create one main store and at least one optional sub-store.

- Vendors can create, edit, publish and archive physical product listings using category-specific attributes.

- Anonymous visitors can browse, search and open product/store pages.

- Authenticated users can perform agreed persistent social actions.

- Contact clicks are tracked and clearly distinguished from inquiries and confirmed sales.

- Administration can review reports and moderate prohibited listings/content.

- Core flows work on agreed phone and desktop browsers and the app is installable where supported.

- Backup/restore, monitoring, error handling and incident contact processes are in place.

- Pilot feedback is collected and prioritized into a versioned change backlog.

## 17.3 Definition of done

A feature is complete when its requirements and acceptance criteria are met; authorization, validation, logging and error states are implemented; automated tests pass; user-facing text is reviewed; operational impacts are documented; and the Product Owner accepts the result in the target environment.

# 18. Release Roadmap and Prioritization

The roadmap is a proposed sequencing plan. The full-system specification includes all approved product capabilities; implementation will proceed in phases based on validation, budget, delivery capacity and pilot evidence.

| **Phase** | **Included capabilities** | **Purpose / exit focus** |
| --- | --- | --- |
| **Foundation / Release 0** | **Domain model; UX flows; identity; vendor onboarding; store hierarchy; category model; infrastructure, CI/CD, observability and security baseline.** | **Establish reliable foundation.** |
| **MVP / Vendor pilot** | **PWA; anonymous browsing; unified account; vendor onboarding; main store/sub-stores; physical product catalogue; images; category attributes; product/store pages; search; WhatsApp click-to-chat; basic admin/moderation; basic event analytics; pilot feedback.** | **Validate activation, product publishing, discovery and contact intent with 70–80 participating vendors.** |
| **Release 1 / Engagement** | **Follows, likes, comments, saves, product/store reviews, notification preferences, short-form product demonstration content, richer discovery and vendor analytics.** | **Improve repeat engagement and vendor utility.** |
| **Release 2 / Vendor services** | **Subscriptions and entitlements, education, assessments, training certificates, separate business verification, advanced admin reports, optional authorized WhatsApp Business integration.** *(v0.2: the Monetization Plan's plans, add-ons, weekly option and four-week test, FR-BILL-009 to FR-BILL-020. The 2027 scenarios count revenue from Q1 2027; the delivery date is Open.)* | **Test value-based monetization and vendor capability development.** |
| **Release 3 / AI and growth** | **AI marketing studio, synthetic presenter videos, AI intelligence summaries, creator campaign marketplace, advanced promotions, recommendation improvements.** | **Introduce premium capabilities under cost and trust controls.** |
| **Scale / Architecture evolution** | **Extract services where justified, adopt asynchronous event processing and dedicated search/analytics infrastructure as demand requires; consider Kubernetes when operationally justified.** | **Scale sustainably without premature infrastructure overhead.** |

## 18.1 MVP exclusions that remain in the full vision

Features such as AI-generated presenter videos, creator campaigns, advanced training/certification, advanced subscription billing, authorized WhatsApp Business message ingestion and sophisticated predictive analytics may be deferred from MVP, but remain documented as later capabilities unless explicitly rejected through change control.

*(v0.2)* **Built after v0.1, ahead of this sequence:** the separate admin portal with monitoring, analytics and bulk moderation tools; staff and ambassador accounts; Google sign-in; email verification; password recovery by email, SMS and WhatsApp; Brevo email; Cloudinary uploads with reels, statuses and post placements; link previews; the Studio insights dashboard; responsive layouts and appearance themes; Vercel deployment (DEC-0024 to DEC-0063).

# 19. Risks and Mitigations

| **ID** | **Risk** | **Mitigation** |
| --- | --- | --- |
| **R-01** | **Vendor interest may not translate into consistent usage.** | **Run a time-boxed pilot; define activation and 30/60/90-day retention metrics; conduct vendor interviews.** |
| **R-02** | **Vendor participation may not translate into willingness to pay.** | **Do not assume paid conversion; test price/plan willingness after observed value.** |
| **R-03** | **Customer demand may be lower than vendor supply.** | **Measure traffic, search intent, no-result searches and vendor contact actions; validate acquisition channels.** |
| **R-04** | **Vendors may fail to update availability or respond to customers.** | **Provide reminders, freshness signals, simple management workflows and vendor activity metrics.** |
| **R-05** | **The platform may be blamed for fraud or poor fulfilment despite off-platform transactions.** | **Clear disclaimers, verified-business process, report handling, moderation and transparent support boundaries.** |
| **R-06** | **WhatsApp integration may be misunderstood as access to private chats.** | **Explain click-to-chat limitations; use only opted-in authorized Business API integration.** |
| **R-07** | **AI media generation may become too expensive or produce misleading output.** | **Use credit limits, cost monitoring, previews, disclosures, content moderation and provider abstraction.** |
| **R-08** | **Product specifications vary widely by category.** | **Use category attribute definitions and validated flexible attributes; monitor search/filter performance.** |
| **R-09** | **Social content can introduce spam, abuse or copyright issues.** | **Rights confirmation, reporting, moderation, upload controls and repeat-offender enforcement.** |
| **R-10** | **Microservices and Kubernetes may add unnecessary operational burden.** | **Start modular; extract only when measurable operational/business triggers justify it.** |
| **R-11** | **Analytics may collect excessive personal information or produce misleading claims.** | **Data minimization, metric definitions, aggregated reports, access controls and human review of AI insights.** |
| **R-12** | **A single vendor owner account may be insufficient for larger businesses.** | **Keep a future delegated staff-permission path in the domain design without requiring it for MVP.** *(v0.2: offered on the Business plan, FR-BILL-018)* |
| ***(v0.2)* R-13** | **Revenue may fall far short of the 50,000,000 FCFA target: even the best scenario is 5 million short.** | **Measure payment rates from the first paid plans; improve them before expanding beyond Buea; find running costs and the break-even point (OD-022).** |
| ***(v0.2)* R-14** | **Weekly payers may stop after week one, and fees may eat small payments.** | **Run the four-week test with a small group and track net revenue after fees (FR-BILL-019); ask those who stop why.** |
| ***(v0.2)* R-15** | **Hiding products on lapse may feel like a penalty and push vendors away.** | **Hide, never delete; warn before the period ends; restore everything on renewal (FR-BILL-013, FR-BILL-015).** |
| ***(v0.2)* R-16** | **Preview deployments use the Production API, so testers can change real data.** | **Keep Vercel Preview Deployment Protection on (DEC-0063); provision a staging API when justified.** |

# 20. Open Decisions and Decision Register

The following items are intentionally not finalized. They should be answered through stakeholder review, pilot evidence, technical validation or legal review. Defaults below are recommendations for planning only, not approved decisions.

| **Decision ID** | **Open item** | **Current position** | **Next action** |
| --- | --- | --- | --- |
| **OD-001** | **Final product name, brand and domain.** | ***(v0.2)* Name and brand resolved: SiMBBiZ, wordmark-only logo (DEC-0036). Domain: Vercel-provided for now (DEC-0063).** | **Choose a custom domain.** |
| **OD-002** | **Initial supported languages.** | ***(v0.2)* Resolved: English and French at launch (DEC-0020).** | **Settle translation ownership and fallback (ODP-0001).** |
| **OD-003** | **Exact free product allowance and paid listing tiers.** | ***(v0.2)* Superseded by the Monetization Plan: Starter 10, Growth 40, Business 150 product spaces, extra spaces at 200 a month (Proposed to test). Final values continue as OD-021.** | **Test with vendors.** |
| **OD-004** | **Subscription billing frequency and payment provider.** | ***(v0.2)* Frequency: monthly, with a weekly option for Growth and Business (MP, Proposed; four-week test). Method: Mobile Money and cash. Provider: Open (OD-027).** | **Run the four-week test; choose the Mobile Money provider.** |
| **OD-005** | **Eligibility and exact fields for Verified Business.** | **Separate from training certificate.** | **Define evidence, review, expiry and appeal policies.** |
| **OD-006** | **Review eligibility requirements.** | **Account required; no verified purchase assumption.** | **Decide whether reviews require a vendor interaction or other proof.** |
| **OD-007** | **Product stock quantity versus availability-only model.** | **Availability status required; quantity optional.** | **Confirm whether stock quantity is needed for pilot.** |
| **OD-008** | **Exact location precision and map-based discovery.** | **Store location can be used; customer location not required by default.** | **Confirm whether MVP needs map view or city/area search only.** |
| **OD-009** | **Vendor staff / multiple operator accounts.** | ***(v0.2)* Offered as a Business-plan extra (MP, Proposed).** | **Define what staff can do and when it is built.** |
| **OD-010** | **AI marketing provider, languages, presenter rights and credit pricing.** | **Later release.** | **Run cost, quality, rights and user testing before implementation.** |
| **OD-011** | **WhatsApp Business API use case and provider approval.** | **Optional, vendor opt-in, later release.** | **Define exact permitted data, message use, retention and vendor support.** |
| **OD-012** | **Initial hosting budget and infrastructure provider.** | ***(v0.2)* Provider resolved: Vercel (DEC-0063). Budget Open (OD-022).** | **Cost and reliability review before production launch.** |
| **OD-013** | **Pilot load and capacity targets.** | **Do not assume based only on vendor count.** | **Define expected concurrent browsing, media traffic and upload volume.** |
| **OD-014** | **Availability, RPO and RTO commitments.** | **Proposed 99.5% / 24-hour RPO / 8-hour RTO.** *(v0.2: targets to be set from measured pilot baselines, DEC-0019)* | **Approve after hosting and operational capacity review.** |
| **OD-015** | **Exact content retention and user data deletion policy.** | **Data minimization and legally reviewed retention.** *(v0.2: base policy 2 years active, 5 years archive, then anonymised, DEC-0018)* | **Obtain legal review for launch markets.** |
| **OD-016** | **Creator marketplace launch scope and compensation model.** | **Future capability.** | **Validate creator demand, campaign workflow, rights and payments.** |
| **OD-017** | **Vendor pilot duration and quantitative success targets.** | **70–80 participating vendors; duration/metrics not yet confirmed.** | **Agree pilot timeline and activation/retention/feedback measures.** |
| **OD-018** | **Whether reviews are allowed for vendor-owned products/stores.** | **Anti-abuse policy required.** | **Define conflict-of-interest handling and disclosure.** |
| **OD-019** | **Whether sub-store URLs are public and independently searchable.** | **Recommended: yes, subject to vendor settings.** | **Confirm public discoverability and SEO behaviour.** |
| **OD-020** | **Currency and internationalization policy beyond Cameroon.** | **XAF default; model should support ISO currency codes.** *(v0.2: confirmed for the pilot, DEC-0017)* | **Confirm expansion order and tax/pricing display policy.** |
| ***(v0.2)* OD-021** | **Final prices, product space limits and reel limits.** | **Monetization Plan values are proposals to test.** | **Decide after the tests (MP §Still to decide).** |
| ***(v0.2)* OD-022** | **Running costs and the break-even point.** | **Not yet known; hosting, video storage, staff, marketing, payment fees, taxes and investor profit share not yet deducted.** | **Estimate costs (MP §Still to decide).** |
| ***(v0.2)* OD-023** | **Temporary follow-reward spaces and how they affect demand for paid spaces.** | **Named in the plan, not defined.** | **Define the reward, then decide (MP §Still to decide).** |
| ***(v0.2)* OD-024** | **Whether to add a sales commission once payments happen inside the app.** | **Conflicts with the current scope: no buyer checkout or payments (§3.2, BR-013, DEC-0002).** | **Product owner decision; adopting it needs an explicit scope change (MP §Still to decide).** |
| ***(v0.2)* OD-025** | **How vendors are attributed to ambassadors, what "verified vendor" means for the 100 FCFA payment, and how ambassadors are paid.** | **Cost assumption in the plan; no attribution built.** | **Define the rule and the report.** |
| ***(v0.2)* OD-026** | **Which products are hidden first on lapse, whether there is a grace period, and whether the rule also applies to monthly plans.** | **Plan says hide, not delete (weekly option).** | **Decide before FR-BILL-015 is built.** *(v0.2.3: Resolved by DEC-0067 — no plan hides the whole store with no grace period; above the allowance the most recently published pause first, weekly and monthly alike; Proposed values)* |
| ***(v0.2)* OD-027** | **Mobile Money provider or aggregator, and how cash payments are collected and recorded.** | **Mobile Money and cash named in the plan.** | **Compare providers and fees.** *(v0.2.3: Resolved for Mobile Money: Fapshi, DEC-0067. Cash collection still Open.)* |
| ***(v0.2)* OD-028** | **What each analytics level contains (basic counts, views and enquiries, detailed), given that "proof first" shows every vendor their views and enquiries.** | **Vendors see Studio insights today (DEC-0035).** | **Define the levels without removing the proof that drives upgrades.** |
| ***(v0.2)* OD-029** | **Super Admin role granted from the portal.** | **Implemented 2026-12-31 (commits 8d076b8, 41221e8); no decision entry.** | **Confirm and record it in the decision log.** |
| ***(v0.2)* OD-030** | **Free listing limit setting: 25 today (`catalogue.free_listing_limit`) versus 10 in the Starter plan.** | **Plan value Proposed.** | **Decide whether and when to change the platform setting.** *(v0.2.3: Resolved by DEC-0067 — the setting is superseded; product spaces come from the plan: trial ~~50~~ 10 (v0.2.4, DEC-0068), Growth 40, Business 150)* |

## 20.1 Confirmed product decisions

| **Decision ID** | **Confirmed decision** |
| --- | --- |
| **CD-001** | **The platform supports physical goods only; service listings are out of scope.** |
| **CD-002** | **One unified user account; no mandatory customer/vendor choice at initial sign-up.** |
| **CD-003** | **Anonymous public browsing is permitted; account is required for persistent social interactions.** |
| **CD-004** | **A user can become a vendor using the same account and can continue to use the platform as a customer.** |
| **CD-005** | **Each vendor has one main store with multiple sub-stores/departments.** |
| **CD-006** | **Vendor-customer product transactions occur outside the platform in the initial scope.** |
| **CD-007** | **WhatsApp click-to-chat is supported; private conversations are not accessible through an ordinary link.** |
| **CD-008** | **WhatsApp Business API integration is optional, authorized and vendor-opt-in.** |
| **CD-009** | **AI must not silently mark an inferred purchase as a completed sale; vendor confirmation is required.** |
| **CD-010** | **Vendor monetization follows a value-first approach; pilot participation does not imply willingness to pay.** |
| **CD-011** | **AI marketing content, including synthetic human-like presenters, is an optional later capability with rights and cost controls.** |
| **CD-012** | **Vendor education certificates and business verification are separate.** |
| **CD-013** | **The product is a responsive installable PWA for phone and laptop/desktop browsers.** |
| **CD-014** | **Architecture is modular and Docker-based; microservices and Kubernetes are later evolution options when justified.** |
| **CD-015** | **The platform admin portal should analyze permitted, aggregated interactions and usage to inform improvements.** |
| **CD-016** | **The founder’s prior product decisions take precedence over conflicting supplementary documentation.** |
| ***(v0.2)* CD-017** | **The SiMBBiZ Monetization Plan (22 Dec 2026) is the leading document; where it disagrees with this SRS or another project document, the plan prevails. Its prices and limits are proposals to test (DEC-0064).** |
| ***(v0.2)* CD-018** | **SiMBBiZ is free to start and sell; vendors pay to grow; buyers pay nothing (MP).** |
| ***(v0.2)* CD-019** | **The product name is SiMBBiZ, with a wordmark-only logo (DEC-0036).** |
| ***(v0.2)* CD-020** | **English and French at launch (DEC-0020); XAF as the pilot currency, stored as integer amounts (DEC-0017).** |
| ***(v0.2)* CD-021** | **TypeScript, Express and React + Vite in npm workspaces (DEC-0021, DEC-0022); Cloudinary for media (DEC-0016); Vercel for hosting (DEC-0063).** |
| ***(v0.2)* CD-022** | **Only vendors post, through a store they own; no person-to-person chat; follows and likes target stores, never people (DEC-0024, DEC-0029).** |
| ***(v0.2)* CD-023** | **Store status belongs to the Super Admin; vendors only hide or show an approved store (DEC-0034).** |
| ***(v0.2)* CD-024** | **A separate admin portal for Super Admin and Admin; only the Super Admin registers staff and ambassadors (DEC-0040, DEC-0041).** |

# Appendix A. Glossary

| **Term** | **Definition** |
| --- | --- |
| **Anonymous visitor** | **A person using public platform features without an authenticated account.** |
| **Registered user** | **A person with a unified platform account.** |
| **Vendor** | **A registered user who has completed vendor onboarding and has vendor capabilities.** |
| **Main store** | **The primary public store associated with a vendor.** |
| **Sub-store** | **A department or subordinate store under a vendor’s main store.** |
| **Physical good** | **A tangible product that can be published, demonstrated and sold.** |
| **Product attribute** | **A category-specific specification such as RAM, size, colour or capacity.** |
| **PWA** | **Progressive Web App: a web application that can be installed on supported devices.** |
| **Contact click** | **A recorded action that opens a vendor contact destination; not proof of a conversation or sale.** |
| **Confirmed sale** | **A sale outcome explicitly confirmed by the vendor or an approved evidence source.** |
| **Verified Business** | **A status based on a distinct business/identity verification process.** |
| **Certified Vendor** | **A status indicating completion of a platform learning/certification requirement.** |
| **Sponsored placement** | **Paid content placement visibly distinguished from organic discovery.** |
| ***(v0.2)* Plan** | **A vendor package — Starter (free), Growth or Business — setting product spaces, reel limits, analytics level and extras (§5.2.1).** |
| ***(v0.2)* Product space** | **Room for one listed product; a plan includes a number of them and extra spaces can be bought.** |
| ***(v0.2)* Boost** | **A paid 3- or 7-day promotion labelled "Sponsored".** |
| ***(v0.2)* Reel** | **A short vertical video post shown in the Reels feed; plans limit its length and monthly count.** |
| ***(v0.2)* Basic / enhanced verification** | **Basic: a free check of phone, ID and business details. Enhanced: a paid yearly check that includes a shop visit.** |
| ***(v0.2)* Weekly option** | **Paying for Growth or Business by the week; dearer over a year than monthly.** |
| ***(v0.2)* Ambassador** | **Staff account that supports vendor recruitment; cannot open a store.** |
| ***(v0.2)* FCFA** | **The CFA franc (ISO code XAF), the currency of all amounts in the Monetization Plan.** |
| **JSONB** | **A PostgreSQL data type for queryable JSON documents.** |
| **RPO** | **Recovery Point Objective: maximum targeted data loss measured in time.** |
| **RTO** | **Recovery Time Objective: target time to restore a service after disruption.** |

# Appendix B. Requirement traceability guidance

Every implementation backlog item should reference one or more SRS requirement IDs and, where applicable, a user story. Every requirement should have at least one verification method (test, inspection, demonstration or analysis). Changes to approved requirements should record the reason, impact, decision owner, version and affected requirements/data/API/UX components.

# Appendix C. Important implementation cautions

- Do not build buyer checkout, order fulfilment or service booking into this product without an explicit product-scope change.

- Do not split vendor and customer identities into separate accounts.

- Do not treat WhatsApp clicks as confirmed customer inquiries or sales.

- Do not access personal WhatsApp chats through unsupported means.

- Do not mix training certificate status with business verification.

- Do not store media binaries in the relational database.

- Do not create a fixed product table column for every category specification.

- Do not commit to microservices/Kubernetes before operational and scaling needs justify them.

- Do not hardcode plan prices, product limits or AI credits that should be configurable.

- *(v0.2)* Do not charge buyers, and do not sell reviews or ratings.

- *(v0.2)* Do not delete a vendor's products when a paid period lapses; hide them.

- *(v0.2)* Do not build a sales commission or in-app buyer payments without an explicit scope decision (OD-024).

> CONFIDENTIAL WORKING DOCUMENT  •  SRS v0.2  •  Page {PAGE}
