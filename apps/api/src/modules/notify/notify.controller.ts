import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Patch,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  RegisterPushTokenRequest,
  UpdateNotificationSettingsRequest,
  type NotificationSettings,
} from '@boro/schemas';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { AuthGuard, CurrentLearner } from '../auth/auth.guard.js';
import type { AuthenticatedLearner } from '../auth/auth.service.js';
import type { NotifyService } from './notify.service.js';
import { NOTIFY_SERVICE } from './notify.tokens.js';

/**
 * Push notifications, the server half — T-055a, `03 NT-11`, `05 §12`. The app's half
 * (permission, token registration, a tapped push's deep link, the preferences screen)
 * is T-055b. No `Idempotency-Key`: nothing here is awarded, and a replay writes the same.
 */
@ApiTags('notifications')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller({ path: 'me', version: '1' })
export class NotifyController {
  constructor(@Inject(NOTIFY_SERVICE) private readonly notify: NotifyService) {}

  @Get('notifications')
  @ApiOperation({ summary: 'Push toggles per category, quiet hours and the reminder time' })
  async settings(@CurrentLearner() learner: AuthenticatedLearner): Promise<NotificationSettings> {
    return this.notify.settings(learner);
  }

  @Patch('notifications')
  @ApiOperation({ summary: 'Change any subset of the notification preferences' })
  async update(
    @CurrentLearner() learner: AuthenticatedLearner,
    @Body(new ZodValidationPipe(UpdateNotificationSettingsRequest))
    body: UpdateNotificationSettingsRequest,
  ): Promise<NotificationSettings> {
    return this.notify.update(learner, body);
  }

  @Put('push-token')
  @HttpCode(204)
  @ApiOperation({ summary: "Register this device's Expo push token and current UTC offset" })
  async registerToken(
    @CurrentLearner() learner: AuthenticatedLearner,
    @Body(new ZodValidationPipe(RegisterPushTokenRequest)) body: RegisterPushTokenRequest,
  ): Promise<void> {
    await this.notify.registerToken(learner, body);
  }

  @Delete('push-token')
  @HttpCode(204)
  @ApiOperation({ summary: 'Stop pushes to this device' })
  async clearToken(@CurrentLearner() learner: AuthenticatedLearner): Promise<void> {
    await this.notify.clearToken(learner);
  }
}
