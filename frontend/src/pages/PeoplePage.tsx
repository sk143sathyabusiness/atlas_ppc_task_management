import { UsersPage } from './admin/UsersPage'

// Shadow of the Admin user management, available to PPC/HOD/others with
// people rights without opening the Admin area. Reads and writes go straight
// to Supabase (Postgres) through the same hooks and the invite-user function.
export function PeoplePage() {
  return <UsersPage />
}
