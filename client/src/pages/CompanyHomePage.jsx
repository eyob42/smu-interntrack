import PortalPlaceholder from './portal/PortalPlaceholder'

export default function CompanyHomePage() {
  return (
    <PortalPlaceholder
      roleLabel="Company"
      comingSoon={[
        'Edit the company profile.',
        'Publish and close internship postings.',
        'Review applications and assign supervisors.',
      ]}
    />
  )
}
