import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Ip,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import type { z } from 'zod';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  DeletionRequest,
  ExportRequest,
  ProgressQuery,
  type ProgressResponse,
  ReportQuery,
  type ReportResponse,
  type ExportBundle,
  GoogleSignInRequest,
  GuestStartRequest,
  LoginRequest,
  LogoutRequest,
  OnboardingRequest,
  UpdateSettingsRequest,
  type UserSettings,
  RefreshRequest,
  RegisterRequest,
  type AuthResponse,
  type SessionUser,
  type TokenPair,
} from '@boro/schemas';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { AuthGuard, CurrentLearner, OptionalAuthGuard, OptionalLearner } from './auth.guard.js';
import type { AuthService, AuthenticatedLearner } from './auth.service.js';
import { AUTH_SERVICE } from './auth.tokens.js';

/**
 * `05 §7`, narrowed by `20 §3.1`: Google Sign-In and email/password only.
 *
 * None of these award anything, so none takes an `Idempotency-Key`: a retried sign-in
 * issues a second session, which is harmless, and a retried refresh with the same
 * token is exactly the reuse the rotation scheme is built to detect.
 */
@ApiTags('auth')
@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(@Inject(AUTH_SERVICE) private readonly auth: AuthService) {}

  @Post('guest')
  @HttpCode(200)
  @ApiOperation({ summary: 'Start, or resume, the guest bound to this install' })
  async guest(
    @Ip() ip: string,
    @Body(new ZodValidationPipe(GuestStartRequest)) body: GuestStartRequest,
  ): Promise<AuthResponse> {
    return this.auth.startGuest(body, ip);
  }

  @Post('register')
  @UseGuards(OptionalAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Create an account with email and password',
    description: 'Called with a guest access token, upgrades that guest in place.',
  })
  async register(
    @Ip() ip: string,
    @Body(new ZodValidationPipe(RegisterRequest)) body: RegisterRequest,
    @OptionalLearner() caller: AuthenticatedLearner | null,
  ): Promise<AuthResponse> {
    return this.auth.register(body, ip, caller);
  }

  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Sign in with email and password' })
  async login(
    @Ip() ip: string,
    @Body(new ZodValidationPipe(LoginRequest)) body: LoginRequest,
  ): Promise<AuthResponse> {
    return this.auth.login(body, ip);
  }

  @Post('google')
  @HttpCode(200)
  @UseGuards(OptionalAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Sign in (or up) with a Google ID token',
    description:
      'Called with a guest access token and a NEW Google account, upgrades that guest ' +
      'in place. An existing Google account always wins; the guest is left untouched.',
  })
  async google(
    @Ip() ip: string,
    @Body(new ZodValidationPipe(GoogleSignInRequest)) body: GoogleSignInRequest,
    @OptionalLearner() caller: AuthenticatedLearner | null,
  ): Promise<AuthResponse> {
    return this.auth.signInWithGoogle(body, ip, caller);
  }

  @Post('refresh')
  @HttpCode(200)
  @ApiOperation({ summary: 'Rotate the refresh token and get a new access token' })
  async refresh(
    @Body(new ZodValidationPipe(RefreshRequest)) body: RefreshRequest,
  ): Promise<TokenPair> {
    return this.auth.refresh(body);
  }

  @Post('logout')
  @HttpCode(204)
  @ApiOperation({ summary: 'Sign this device out' })
  async logout(@Body(new ZodValidationPipe(LogoutRequest)) body: LogoutRequest): Promise<void> {
    await this.auth.logout(body);
  }

  @Post('logout-all')
  @HttpCode(204)
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Sign out everywhere and invalidate live access tokens' })
  async logoutAll(@CurrentLearner() learner: AuthenticatedLearner): Promise<void> {
    await this.auth.logoutEverywhere(learner);
  }
}

@ApiTags('auth')
@Controller({ path: 'me', version: '1' })
export class MeController {
  constructor(@Inject(AUTH_SERVICE) private readonly auth: AuthService) {}

  /**
   * `03 ON-10`, T-058 — a Play policy requirement. The body must say `DELETE`, so a
   * stray tap cannot erase an account. Nothing is awarded, so no `Idempotency-Key`: a
   * repeat finds the account already gone (`ACCOUNT_DELETED`).
   */
  /**
   * `03 ON-10`, `05 §10`, T-058: the learner's own data as JSON. Read-only, so no
   * `Idempotency-Key`. `format` is `json` only in v0.1.
   */
  /** T-036: the learner day for the home screen. Read-only; local day from the offset. */
  @Get('progress')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Today XP and goal, the streak as of today, pearls, due reviews, next lesson',
  })
  async progress(
    @CurrentLearner() learner: AuthenticatedLearner,
    @Query(new ZodValidationPipe(ProgressQuery)) query: z.infer<typeof ProgressQuery>,
  ): Promise<ProgressResponse> {
    return this.auth.progress(learner, query.tzOffsetMinutes);
  }

  /** T-051, AQ27: weekly or monthly report. Read-only; guests included; nothing awarded. */
  @Get('report')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Weekly or monthly report: XP, study, words, streak, six-skill radar',
  })
  async report(
    @CurrentLearner() learner: AuthenticatedLearner,
    @Query(new ZodValidationPipe(ReportQuery)) query: z.infer<typeof ReportQuery>,
  ): Promise<ReportResponse> {
    return this.auth.report(learner, query.period, query.tzOffsetMinutes);
  }

  @Get('export')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Download everything this learner owns, as JSON' })
  async export(
    @CurrentLearner() learner: AuthenticatedLearner,
    @Query(new ZodValidationPipe(ExportRequest)) _query: z.infer<typeof ExportRequest>,
  ): Promise<ExportBundle> {
    return this.auth.exportData(learner);
  }

  @Post('delete')
  @HttpCode(204)
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Delete this account (anonymised; learning history kept without identity)',
  })
  async delete(
    @CurrentLearner() learner: AuthenticatedLearner,
    @Body(new ZodValidationPipe(DeletionRequest)) _body: DeletionRequest,
  ): Promise<void> {
    await this.auth.deleteAccount(learner);
  }

  /** T-021, AQ18: no reward, so no `Idempotency-Key` — a repeat simply overwrites. */
  @Post('onboarding')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Record why the learner is learning and their daily goal' })
  async onboarding(
    @CurrentLearner() learner: AuthenticatedLearner,
    @Body(new ZodValidationPipe(OnboardingRequest)) body: OnboardingRequest,
  ): Promise<SessionUser> {
    return this.auth.onboard(learner, body);
  }

  @Get('settings')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "The learner's synced settings" })
  async settings(@CurrentLearner() learner: AuthenticatedLearner): Promise<UserSettings> {
    return this.auth.settings(learner);
  }

  /** T-057, AQ26: no reward, so no `Idempotency-Key` — a replay writes the same values. */
  @Patch('settings')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Change any subset of the synced settings' })
  async updateSettings(
    @CurrentLearner() learner: AuthenticatedLearner,
    @Body(new ZodValidationPipe(UpdateSettingsRequest)) body: UpdateSettingsRequest,
  ): Promise<UserSettings> {
    return this.auth.updateSettings(learner, body);
  }

  @Get()
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'The signed-in learner' })
  async me(@CurrentLearner() learner: AuthenticatedLearner): Promise<SessionUser> {
    return this.auth.me(learner);
  }
}
