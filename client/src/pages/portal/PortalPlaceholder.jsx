import StatusBadge from '../../components/StatusBadge'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../../components/ui/card'

// Shared placeholder shell for the four portal homes. Frontend 2 and 3 replace
// the bodies with real dashboards.
export default function PortalPlaceholder({ roleLabel, comingSoon }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">{roleLabel} portal</CardTitle>
        <CardDescription>
          The shell, theme, session handling and role routing are live. The data views for this
          role arrive in the next frontend slices.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <ul className="flex flex-col gap-1 text-sm text-muted-foreground">
          {comingSoon.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center gap-2 border-t border-hairline pt-3">
          <span className="text-xs text-muted-foreground">Status badges ready:</span>
          <StatusBadge status="pending" />
          <StatusBadge status="approved" />
          <StatusBadge status="rejected" />
          <StatusBadge status="not_submitted" />
          <StatusBadge status="overdue" />
          <StatusBadge status="active" />
          <StatusBadge status="evaluation_pending" />
          <StatusBadge status="complete" />
          <StatusBadge status="incomplete" />
          <StatusBadge status="regular" />
          <StatusBadge status="extension" />
        </div>
      </CardContent>
    </Card>
  )
}
