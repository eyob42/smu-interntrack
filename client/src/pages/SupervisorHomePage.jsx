import PortalPlaceholder from './portal/PortalPlaceholder'

export default function SupervisorHomePage() {
  return (
    <PortalPlaceholder
      roleLabel="Supervisor"
      comingSoon={[
        'See assigned interns with approved-report progress.',
        'Approve or reject biweekly reports with feedback.',
        'Submit the 23-area appraisal evaluation.',
      ]}
    />
  )
}
