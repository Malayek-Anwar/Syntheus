import { redirect } from 'next/navigation'
import { getCurrentUserIdentity } from '@/utils/auth'

export default async function HomePage() {
  const identity = await getCurrentUserIdentity()

  if (identity.isAdmin) {
    redirect('/admin')
  }

  if (identity.student) {
    if (identity.student.account_status === 'pending') {
      redirect('/login?pending=true')
    }
    if (identity.student.account_status === 'active') {
      redirect('/student')
    }
    redirect('/unauthorized')
  }

  if (identity.user) {
    redirect('/unauthorized')
  }

  // If not logged in, redirect to login
  redirect('/login')
}
