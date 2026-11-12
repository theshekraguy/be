import { Body, Controller, Get, HttpCode, Inject, Ip, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  GoogleSignInRequest,
  LoginRequest,
  LogoutRequest,
  RefreshRequest,
  RegisterRequest,
  type AuthResponse,
  type SessionUser,
  type TokenPair,
} from '@boro/schemas';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { AuthGuard, CurrentLearner } from './auth.guard.js';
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

  @Post('register')
  @ApiOperation({ summary: 'Create an account with email and password' })
  async register(
    @Ip() ip: string,
    @Body(new ZodValidationPipe(RegisterRequest)) body: RegisterRequest,
  ): Promise<AuthResponse> {
    return this.auth.register(body, ip);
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
  @ApiOperation({ summary: 'Sign in (or up) with a Google ID token' })
  async google(
    @Ip() ip: string,
    @Body(new ZodValidationPipe(GoogleSignInRequest)) body: GoogleSignInRequest,
  ): Promise<AuthResponse> {
    return this.auth.signInWithGoogle(body, ip);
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

  @Get()
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'The signed-in learner' })
  async me(@CurrentLearner() learner: AuthenticatedLearner): Promise<SessionUser> {
    return this.auth.me(learner);
  }
}
