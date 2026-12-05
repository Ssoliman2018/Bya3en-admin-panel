import { redirect } from 'next/navigation';

import pathsConfig from '~/config/paths.config';

/**
 * The admin panel has no public sign-up. Team members get an account and are
 * linked to admin_team by a Super Admin (see public.grant_platform_admin).
 */
function SignUpPage() {
  redirect(pathsConfig.auth.signIn);
}

export default SignUpPage;
