import { Badge } from './ui/badge'
import { cn } from 'cn'

// Canonical status presentation shared by every portal. `overdue` is always a
// computed warning, never a stored status value.
const STATUS_STYLES = {
  pending: 'bg-amber-100 text-amber-900 border border-amber-300',
  approved: 'bg-emerald-100 text-emerald-900 border border-emerald-300',
  rejected: 'bg-red-100 text-red-900 border border-red-300',
  accepted: 'bg-emerald-100 text-emerald-900 border border-emerald-300',
  not_submitted: 'bg-slate-100 text-slate-700 border border-slate-300',
  overdue: 'bg-red-600 text-white border border-red-700',
  active: 'bg-emerald-100 text-emerald-900 border border-emerald-300',
  evaluation_pending: 'bg-blue-100 text-blue-900 border border-blue-300',
  complete: 'bg-navy text-white border border-navy',
  incomplete: 'bg-red-100 text-red-900 border border-red-300',
  regular: 'bg-navy/10 text-navy border border-navy/30',
  extension: 'bg-gold/20 text-amber-900 border border-gold',
}

const STATUS_LABELS = {
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
  accepted: 'Accepted',
  not_submitted: 'Not submitted',
  overdue: 'Overdue',
  active: 'Active',
  evaluation_pending: 'Evaluation pending',
  complete: 'Complete',
  incomplete: 'Incomplete',
  regular: 'Regular',
  extension: 'Extension',
}

export default function StatusBadge({ status, className }) {
  if (!status) return null
  const normalized = String(status).toLowerCase()
  return (
    <Badge
      variant="outline"
      className={cn(
        'numerals-tabular',
        STATUS_STYLES[normalized] || 'bg-slate-100 text-slate-700 border border-slate-300',
        className
      )}
    >
      {STATUS_LABELS[normalized] || String(status)}
    </Badge>
  )
}
