import PortalPlaceholder from './portal/PortalPlaceholder'

export default function CoordinatorHomePage() {
  return (
    <PortalPlaceholder
      roleLabel="Coordinator"
      comingSoon={[
        'Dashboard KPIs with overdue and completion tracking.',
        'Approve or reject company registrations.',
        'Create students, supervisors and self-found internships.',
      ]}
    />
  )
}
