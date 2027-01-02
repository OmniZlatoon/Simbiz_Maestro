/**
 * `/terms/store-plans` — the store plan terms (DEC-0067), which every checkout
 * links to. The text is written and approved by staff in the admin portal
 * (DEC-0071); it shows a "Draft" label until a version is approved.
 */

import { Link } from 'react-router-dom'
import { LegalDocumentPage } from '../legal/LegalDocumentPage.tsx'

export function StorePlanTermsPage() {
  return (
    <LegalDocumentPage
      slug="store-plans"
      footer={(
        <>
          <Link to="/vendor/plan" className="btn btn--primary btn--md">See plans in your Studio</Link>
          <Link to="/vendor/onboarding" className="btn btn--secondary btn--md">Open a store</Link>
        </>
      )}
    />
  )
}
