import PortalPlaceholder from './portal/PortalPlaceholder'

export default function StudentHomePage() {
  return (
    <PortalPlaceholder
      roleLabel="Student"
      comingSoon={[
        'Browse open internship postings (deadline-aware).',
        'Submit and resubmit biweekly reports with hour balancing.',
        'Track approved hours and progress toward the track target.',
      ]}
    />
  )
}
