import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, Outlet, useNavigate } from '@tanstack/react-router';
import { layout, radius, textStyle } from '@boro/tokens';
import { AdminLoginRequest } from '@boro/schemas';
import { Box, Button, Card, HStack, Stack, Text, ThemeProvider, spaceAt, useTheme } from '@boro/ui';
import { AdminApiError } from './api';
import { builtBy, copy, loginErrorCopy, type LoginFailure } from './copy';
import { forgetLearnerQuery } from './learners';
import { adminMeKey, fetchAdminMe, loginAdmin, logoutAdmin } from './session';

/**
 * Follows the OS. `ThemeProvider` does not read this media query itself —
 * `reduceMotion` is a prop the app supplies (`packages/ui`).
 */
function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (): void => setReduced(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

/**
 * Theme and page fill sit outside the router so a not-found or error render —
 * which TanStack may mount beside the matched route — still has tokens.
 * `appearance` stays `system`, so light and dark both come from the OS.
 */
export function AdminTheme({ children }: { readonly children: ReactNode }): ReactNode {
  const reduceMotion = usePrefersReducedMotion();
  return (
    <ThemeProvider reduceMotion={reduceMotion}>
      <Box background="bg/page" grow style={{ minHeight: '100%' }}>
        {children}
      </Box>
    </ThemeProvider>
  );
}

export function RootShell(): ReactNode {
  return <Outlet />;
}

export function NotFoundPage(): ReactNode {
  return (
    <Box padding={7}>
      <Text token="title-m" accessibilityRole="header">
        {copy.notFound}
      </Text>
    </Box>
  );
}

/**
 * The signed-in layout. `GET /v1/admin/auth/me` decides what to show:
 * 401 → `/login`, 404 → the surface is off (`ADMIN_SESSION_SECRET` unset),
 * anything else unexpected stays on a plain error rather than a half-built shell.
 */
export function SignedInLayout(): ReactNode {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [signingOut, setSigningOut] = useState(false);
  const signingOutRef = useRef(false);
  const theme = useTheme();
  const me = useQuery({
    queryKey: adminMeKey,
    queryFn: fetchAdminMe,
    retry: false,
  });

  async function signOut(): Promise<void> {
    if (signingOutRef.current) return;
    signingOutRef.current = true;
    setSigningOut(true);
    try {
      await logoutAdmin();
      // Drop cached admin data before leaving, so a later screen cannot paint it.
      // The learner search is not in that cache's only copy: it also sits in
      // memory so it never touches the URL, and sign-out has to drop that too.
      queryClient.clear();
      forgetLearnerQuery();
      await navigate({ to: '/login', replace: true });
    } catch {
      // TODO(spec): the brief doesn't say what a failed sign-out shows. Stay put
      // so a network error doesn't look like a signed-out session.
      signingOutRef.current = false;
      setSigningOut(false);
    }
  }

  if (me.isPending) return <Status text={copy.loading} />;
  if (me.error instanceof AdminApiError && me.error.status === 401) {
    return <Navigate to="/login" replace />;
  }
  if (me.error instanceof AdminApiError && me.error.status === 404) return <OffPage />;
  if (me.isError || me.data === undefined) return <Status text={copy.unexpected} />;

  const roles = me.data.roles.join(', ');

  return (
    <Stack grow>
      <Box
        background="bg/surface"
        paddingY={3}
        style={{ borderBottomWidth: 1, borderColor: theme.colors['border/hairline'] }}
      >
        <Box
          paddingX={5}
          style={{ width: '100%', maxWidth: layout.adminMaxWidth, alignSelf: 'center' }}
        >
          <HStack justify="space-between" align="center" gap={5} wrap>
            <HStack align="center" gap={6} wrap>
              <Text token="label-l">{copy.appName}</Text>
              <AdminNav />
            </HStack>
            <HStack align="center" gap={4}>
              <Text token="body-s" color="text/secondary">
                {`${copy.rolesLabel}: ${roles}`}
              </Text>
              <Button
                label={copy.signOut}
                variant="secondary"
                size="sm"
                disabled={signingOut}
                onPress={() => {
                  void signOut();
                }}
              />
            </HStack>
          </HStack>
        </Box>
      </Box>
      <Column maxWidth={layout.adminMaxWidth}>
        <Outlet />
      </Column>
    </Stack>
  );
}

/**
 * Home and the five screens, on every signed-in page, so moving between screens
 * never needs a trip back home. The current one is marked in words for a screen
 * reader (`aria-current`) and by weight and colour for the eye.
 */
function AdminNav(): ReactNode {
  const links = [{ to: '/', title: copy.navHome }, ...SCREENS] as const;
  return (
    <nav aria-label={copy.navLabel}>
      <HStack gap={1} wrap align="center">
        {links.map((link) => (
          <Link
            key={link.to}
            to={link.to}
            activeOptions={{ exact: link.to === '/' }}
            style={{ textDecoration: 'none' }}
          >
            {({ isActive }) => <NavItem title={link.title} active={isActive} />}
          </Link>
        ))}
      </HStack>
    </nav>
  );
}

function NavItem({
  title,
  active,
}: {
  readonly title: string;
  readonly active: boolean;
}): ReactNode {
  return (
    <Box
      paddingX={3}
      paddingY={2}
      borderRadius="sm"
      {...(active ? { background: 'brand/tint' as const } : {})}
    >
      <Text token={active ? 'label-m' : 'body-m'} color={active ? 'brand/text' : 'text/secondary'}>
        {title}
      </Text>
    </Box>
  );
}

export function DashboardPage(): ReactNode {
  return (
    <Stack gap={5}>
      <Text token="title-l" accessibilityRole="header">
        {copy.dashboardTitle}
      </Text>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(auto-fill, minmax(${DASHBOARD_CARD_MIN}px, 1fr))`,
          gap: spaceAt(4),
        }}
      >
        {SCREENS.map((screen) => (
          <Link
            key={screen.to}
            to={screen.to}
            style={{ textDecoration: 'none', display: 'flex', flexDirection: 'column' }}
          >
            <Card>
              <Stack gap={2}>
                <Text token="title-s">{screen.title}</Text>
                <Text token="body-m" color="text/secondary">
                  {screen.about}
                </Text>
              </Stack>
            </Card>
          </Link>
        ))}
      </div>
    </Stack>
  );
}

/**
 * The narrowest a home card gets before the grid drops a column: the learner web
 * column split in two, so three cards sit side by side in the admin column.
 */
const DASHBOARD_CARD_MIN = layout.contentMaxWidth / 2;

export function PlaceholderPage({
  title,
  task,
}: {
  readonly title: string;
  readonly task: string;
}): ReactNode {
  return (
    <Stack gap={3}>
      <Text token="title-l" accessibilityRole="header">
        {title}
      </Text>
      <Text token="body-m">{builtBy(task)}</Text>
    </Stack>
  );
}

export function OffPage(): ReactNode {
  return (
    <Box padding={7}>
      <Text token="title-m" accessibilityRole="header">
        {copy.off}
      </Text>
    </Box>
  );
}

export function LoginPage(): ReactNode {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);
  const [failure, setFailure] = useState<LoginFailure | null>(null);

  async function submit(): Promise<void> {
    // The ref, not the state: the form submit and the button press can both fire
    // in the same turn, before a re-render disables the button.
    if (pendingRef.current) return;
    const parsed = AdminLoginRequest.safeParse({ email, password });
    if (!parsed.success) {
      setFailure('invalid');
      return;
    }
    pendingRef.current = true;
    setPending(true);
    setFailure(null);
    try {
      await loginAdmin(parsed.data);
      // The password lived in component state only for the field. Drop it before
      // navigation; it is never written to the query cache, storage, or a log.
      setPassword('');
      await queryClient.invalidateQueries({ queryKey: adminMeKey });
      await navigate({ to: '/' });
    } catch (err: unknown) {
      pendingRef.current = false;
      setPending(false);
      setFailure(failureFrom(err));
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    void submit();
  }

  return (
    <Column>
      <Card>
        <form onSubmit={onSubmit} noValidate>
          <Stack gap={4}>
            <Text token="title-l" accessibilityRole="header">
              {copy.signInTitle}
            </Text>
            <Field
              id="admin-email"
              label={copy.email}
              value={email}
              disabled={pending}
              autoComplete="email"
              onChange={setEmail}
            />
            <Field
              id="admin-password"
              label={copy.password}
              value={password}
              disabled={pending}
              secure
              autoComplete="current-password"
              onChange={setPassword}
            />
            {failure !== null ? (
              <Text token="body-m" color="danger/text">
                {loginErrorCopy(failure)}
              </Text>
            ) : null}
            <Button
              label={copy.signIn}
              disabled={pending}
              onPress={() => {
                void submit();
              }}
            />
          </Stack>
        </form>
      </Card>
    </Column>
  );
}

function failureFrom(err: unknown): LoginFailure {
  if (err instanceof AdminApiError && err.status === 401) return 'credentials';
  if (err instanceof AdminApiError && err.status === 429) return 'rate';
  return 'generic';
}

function Status({ text }: { readonly text: string }): ReactNode {
  return (
    <Box padding={7}>
      <Text token="body-m">{text}</Text>
    </Box>
  );
}

/**
 * The centred content column. Sign-in keeps the narrow learner web column; the
 * signed-in screens take the wider admin one (`layout.adminMaxWidth`).
 */
function Column({
  children,
  maxWidth = layout.contentMaxWidth,
}: {
  readonly children: ReactNode;
  readonly maxWidth?: number;
}): ReactNode {
  return (
    <Box paddingX={5} paddingY={6} style={{ width: '100%', maxWidth, alignSelf: 'center' }}>
      {children}
    </Box>
  );
}

function Field({
  id,
  label,
  value,
  disabled,
  secure = false,
  autoComplete,
  onChange,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly disabled: boolean;
  readonly secure?: boolean;
  readonly autoComplete: 'email' | 'current-password';
  readonly onChange: (value: string) => void;
}): ReactNode {
  const theme = useTheme();
  const face = textStyle('body-l');
  return (
    <Stack gap={2}>
      <label htmlFor={id}>
        <Text token="label-m" color="text/secondary">
          {label}
        </Text>
      </label>
      <input
        id={id}
        value={value}
        disabled={disabled}
        autoComplete={autoComplete}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        type={secure ? 'password' : 'email'}
        // The password is a controlled field and nowhere else. `type="password"`
        // keeps it out of the page's visible text; the form has no `action`, so a
        // submit cannot put it on the URL.
        onChange={(event) => onChange(event.target.value)}
        style={{
          boxSizing: 'border-box',
          width: '100%',
          color: theme.colors['text/primary'],
          backgroundColor: theme.colors['bg/surface'],
          borderColor: theme.colors['border/strong'],
          // The same 1px hairline `Box` paints for `borderColor`.
          borderWidth: 1,
          borderStyle: 'solid',
          borderRadius: radius.md,
          paddingLeft: spaceAt(4),
          paddingRight: spaceAt(4),
          minHeight: layout.minTouchTarget,
          fontFamily: face.fontFamily,
          fontSize: face.fontSize,
          lineHeight: `${face.lineHeight}px`,
        }}
      />
    </Stack>
  );
}

export const SCREENS = [
  {
    to: '/words',
    title: copy.wordsTitle,
    about: copy.screenAbout.words,
    task: copy.tasks.words,
  },
  {
    to: '/quality',
    title: copy.qualityTitle,
    about: copy.screenAbout.quality,
    task: copy.tasks.quality,
  },
  {
    to: '/learners',
    title: copy.learnersTitle,
    about: copy.screenAbout.learners,
    task: copy.tasks.learners,
  },
  {
    to: '/content',
    title: copy.contentTitle,
    about: copy.screenAbout.content,
    task: copy.tasks.content,
  },
  {
    to: '/audit',
    title: copy.auditTitle,
    about: copy.screenAbout.audit,
    task: copy.tasks.audit,
  },
] as const;
