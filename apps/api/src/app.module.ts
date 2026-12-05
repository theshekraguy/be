import { Module, type DynamicModule } from '@nestjs/common';
import { createDb, ping, type Database } from '@boro/db';
import { systemClock } from '@boro/learning-engine';
import { HealthController } from './modules/health/health.controller.js';
import { ExplanationsController } from './modules/learn/explanations.controller.js';
import { LearnController } from './modules/learn/learn.controller.js';
import { LearnService } from './modules/learn/learn.service.js';
import { LEARN_SERVICE } from './modules/learn/learn.tokens.js';
import { ReviewController } from './modules/review/review.controller.js';
import { ReviewService } from './modules/review/review.service.js';
import { GRADE_SERVICE, MISTAKES_SERVICE, REVIEW_SERVICE } from './modules/review/review.tokens.js';
import { GradeService } from './modules/review/grade.service.js';
import { MistakesController } from './modules/review/mistakes.controller.js';
import { MistakesService } from './modules/review/mistakes.service.js';
import { QuestsController } from './modules/quests/quests.controller.js';
import { AchievementsController } from './modules/achievements/achievements.controller.js';
import { BillingController } from './modules/billing/billing.controller.js';
import { ForestController } from './modules/forest/forest.controller.js';
import { PathController } from './modules/path/path.controller.js';
import { PathService } from './modules/path/path.service.js';
import { PACK_SERVICE, PATH_SERVICE } from './modules/path/path.tokens.js';
import { PackController } from './modules/path/pack.controller.js';
import { PackService } from './modules/path/pack.service.js';
import { VocabController } from './modules/vocab/vocab.controller.js';
import { VocabService } from './modules/vocab/vocab.service.js';
import { VOCAB_SERVICE } from './modules/vocab/vocab.tokens.js';
import { PlacementController } from './modules/assess/placement.controller.js';
import { PlacementService } from './modules/assess/placement.service.js';
import { PLACEMENT_SERVICE } from './modules/assess/placement.tokens.js';
import { ForestService } from './modules/forest/forest.service.js';
import { FOREST_SERVICE } from './modules/forest/forest.tokens.js';
import { BillingService } from './modules/billing/billing.service.js';
import { BILLING_SERVICE } from './modules/billing/billing.tokens.js';
import { AchievementsService } from './modules/achievements/achievements.service.js';
import { ACHIEVEMENTS_SERVICE } from './modules/achievements/achievements.tokens.js';
import { QuestsService } from './modules/quests/quests.service.js';
import { QUESTS_SERVICE } from './modules/quests/quests.tokens.js';
import { ShopController } from './modules/shop/shop.controller.js';
import { ShopService } from './modules/shop/shop.service.js';
import { SHOP_SERVICE } from './modules/shop/shop.tokens.js';
import { MyWordsController } from './modules/my-words/my-words.controller.js';
import { MyWordsService } from './modules/my-words/my-words.service.js';
import { MY_WORDS_SERVICE } from './modules/my-words/my-words.tokens.js';
import { NotebookController } from './modules/notebook/notebook.controller.js';
import { NotebookService } from './modules/notebook/notebook.service.js';
import { NOTEBOOK_SERVICE } from './modules/notebook/notebook.tokens.js';
import { SyncController } from './modules/sync/sync.controller.js';
import { SyncService } from './modules/sync/sync.service.js';
import { SYNC_SERVICE } from './modules/sync/sync.tokens.js';
import { HealthService, type DatabaseProbe } from './modules/health/health.service.js';
import { HEALTH_SERVICE } from './modules/health/health.tokens.js';
import { createGoogleVerifier } from '@boro/identity';
import { AuthController, MeController } from './modules/auth/auth.controller.js';
import { AuthGuard, OptionalAuthGuard } from './modules/auth/auth.guard.js';
import { AuthService } from './modules/auth/auth.service.js';
import { AUTH_SERVICE } from './modules/auth/auth.tokens.js';
import { AdminAuditController } from './modules/admin/admin-audit.controller.js';
import { AdminAuthController } from './modules/admin/admin-auth.controller.js';
import { AdminContentController } from './modules/admin/admin-content.controller.js';
import { AdminLearnersController } from './modules/admin/admin-learners.controller.js';
import { AdminQualityController } from './modules/admin/admin-quality.controller.js';
import { AdminWordsController } from './modules/admin/admin-words.controller.js';
import cron from 'node-cron';
import { JOBS, JobsService, pushJob } from './modules/jobs/jobs.service.js';
import { createExpoPushSender } from '@boro/push';
import { NotifyController } from './modules/notify/notify.controller.js';
import { NotifyService } from './modules/notify/notify.service.js';
import { NOTIFY_SERVICE } from './modules/notify/notify.tokens.js';
import { AdminGuard } from './modules/admin/admin.guard.js';
import { AdminService } from './modules/admin/admin.service.js';
import { ADMIN_SERVICE } from './modules/admin/admin.tokens.js';
import { createTokenIssuer } from './modules/auth/tokens.js';
import { MemoryIdempotencyStore } from './common/interceptors/memory-idempotency.store.js';
import { IdempotencyInterceptor } from './common/interceptors/idempotency.interceptor.js';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { pushDelivery, type Env } from './config/env.js';

export const DATABASE = Symbol('BORO_DATABASE');
export const ENV = Symbol('BORO_ENV');

/**
 * The root module. Composed with `forRoot(env)` rather than reading
 * `process.env` through `@nestjs/config`, so a test constructs the whole app with an
 * explicit environment and no global state.
 */
@Module({})
export class AppModule {
  static forRoot(env: Env, version: string): DynamicModule {
    return {
      module: AppModule,
      // Every learner route sits behind `AuthGuard`. A first launch gets its token
      // from `POST /v1/auth/guest` (T-020), so there is no unauthenticated path to
      // a learner's cards at all.
      controllers: [
        HealthController,
        AuthController,
        MeController,
        LearnController,
        ExplanationsController,
        ReviewController,
        MistakesController,
        QuestsController,
        ShopController,
        SyncController,
        AchievementsController,
        BillingController,
        ForestController,
        PathController,
        PackController,
        VocabController,
        NotebookController,
        MyWordsController,
        AdminAuthController,
        AdminAuditController,
        AdminContentController,
        AdminLearnersController,
        AdminQualityController,
        AdminWordsController,
        PlacementController,
        NotifyController,
      ],
      providers: [
        { provide: ENV, useValue: env },
        {
          // `20 §5.1`: background jobs in-process, off when ENABLE_CRON=false.
          provide: JobsService,
          useFactory: (db: Database): JobsService =>
            new JobsService(db, env.ENABLE_CRON, cron, [
              ...JOBS,
              // T-055a: delivery is an adapter (`05 §13`); `off` schedules no dispatcher.
              ...(pushDelivery(env) === 'expo'
                ? [
                    pushJob(
                      createExpoPushSender({
                        fetch: (url, init) => fetch(url, init),
                        ...(env.EXPO_ACCESS_TOKEN !== undefined
                          ? { accessToken: env.EXPO_ACCESS_TOKEN }
                          : {}),
                      }),
                    ),
                  ]
                : []),
            ]),
          inject: [DATABASE],
        },
        {
          provide: NOTIFY_SERVICE,
          useFactory: (db: Database): NotifyService =>
            new NotifyService(
              db,
              systemClock(() => Date.now()),
            ),
          inject: [DATABASE],
        },
        {
          provide: DATABASE,
          useFactory: (): Database =>
            createDb({
              url: env.DATABASE_URL,
              max: env.DATABASE_POOL_MAX,
              ssl: env.NODE_ENV === 'production',
            }),
        },
        {
          provide: HEALTH_SERVICE,
          useFactory: (db: Database): HealthService => {
            // `SELECT 1` and nothing more: a health probe must not depend on the
            // schema being migrated, or a mid-deploy probe reports a false outage.
            // The query itself lives in `packages/db` — ring 4 does not write SQL
            // and does not import an ORM (CLAUDE.md §3.3).
            const probe: DatabaseProbe = { ping: () => ping(db) };
            return new HealthService(probe, version);
          },
          inject: [DATABASE],
        },
        {
          provide: LEARN_SERVICE,
          useFactory: (db: Database, achievements: AchievementsService): LearnService =>
            new LearnService(
              db,
              systemClock(() => Date.now()),
              achievements,
            ),
          inject: [DATABASE, ACHIEVEMENTS_SERVICE],
        },
        {
          provide: ADMIN_SERVICE,
          useFactory: (db: Database): AdminService =>
            new AdminService(
              db,
              systemClock(() => Date.now()),
              {
                sessionSecret: env.ADMIN_SESSION_SECRET ?? null,
                sessionTtlSeconds: env.ADMIN_SESSION_TTL_SECONDS,
              },
            ),
          inject: [DATABASE],
        },
        AdminGuard,
        {
          provide: PATH_SERVICE,
          useFactory: (db: Database): PathService => new PathService(db),
          inject: [DATABASE],
        },
        {
          provide: PACK_SERVICE,
          useFactory: (db: Database, billing: BillingService): PackService =>
            new PackService(
              db,
              systemClock(() => Date.now()),
              // I8: the one source of truth for what a learner may do (`08 §6` rule 1).
              (userId) => billing.entitlements(userId).features,
            ),
          inject: [DATABASE, BILLING_SERVICE],
        },
        {
          provide: VOCAB_SERVICE,
          useFactory: (db: Database): VocabService =>
            new VocabService(
              db,
              systemClock(() => Date.now()),
            ),
          inject: [DATABASE],
        },
        {
          provide: NOTEBOOK_SERVICE,
          useFactory: (db: Database): NotebookService =>
            new NotebookService(
              db,
              systemClock(() => Date.now()),
            ),
          inject: [DATABASE],
        },
        {
          provide: MY_WORDS_SERVICE,
          useFactory: (db: Database): MyWordsService =>
            new MyWordsService(
              db,
              systemClock(() => Date.now()),
            ),
          inject: [DATABASE],
        },
        {
          provide: PLACEMENT_SERVICE,
          useFactory: (db: Database): PlacementService =>
            new PlacementService(
              db,
              systemClock(() => Date.now()),
            ),
          inject: [DATABASE],
        },
        {
          provide: FOREST_SERVICE,
          useFactory: (db: Database): ForestService => new ForestService(db),
          inject: [DATABASE],
        },
        {
          provide: BILLING_SERVICE,
          useFactory: (): BillingService => new BillingService(systemClock(() => Date.now())),
        },
        {
          provide: ACHIEVEMENTS_SERVICE,
          useFactory: (db: Database): AchievementsService =>
            new AchievementsService(
              db,
              systemClock(() => Date.now()),
            ),
          inject: [DATABASE],
        },
        {
          provide: QUESTS_SERVICE,
          useFactory: (db: Database, achievements: AchievementsService): QuestsService =>
            new QuestsService(
              db,
              systemClock(() => Date.now()),
              achievements,
            ),
          inject: [DATABASE, ACHIEVEMENTS_SERVICE],
        },
        {
          provide: SHOP_SERVICE,
          useFactory: (db: Database): ShopService => new ShopService(db),
          inject: [DATABASE],
        },
        {
          provide: GRADE_SERVICE,
          useFactory: (db: Database, achievements: AchievementsService): GradeService =>
            new GradeService(
              db,
              systemClock(() => Date.now()),
              achievements,
            ),
          inject: [DATABASE, ACHIEVEMENTS_SERVICE],
        },
        {
          provide: MISTAKES_SERVICE,
          useFactory: (db: Database): MistakesService =>
            new MistakesService(
              db,
              systemClock(() => Date.now()),
            ),
          inject: [DATABASE],
        },
        {
          provide: REVIEW_SERVICE,
          useFactory: (db: Database): ReviewService =>
            new ReviewService(
              db,
              systemClock(() => Date.now()),
            ),
          inject: [DATABASE],
        },
        {
          provide: AUTH_SERVICE,
          useFactory: (db: Database): AuthService =>
            new AuthService(
              db,
              systemClock(() => Date.now()),
              createTokenIssuer({
                privateKeyPem: env.JWT_PRIVATE_KEY,
                accessTtlSeconds: env.JWT_ACCESS_TTL_SECONDS,
              }),
              env.GOOGLE_CLIENT_IDS.length > 0
                ? createGoogleVerifier({ clientIds: env.GOOGLE_CLIENT_IDS })
                : null,
              { refreshTtlSeconds: env.JWT_REFRESH_TTL_SECONDS },
            ),
          inject: [DATABASE],
        },
        {
          provide: SYNC_SERVICE,
          useFactory: (
            db: Database,
            store: MemoryIdempotencyStore,
            learn: LearnService,
            grader: GradeService,
            quests: QuestsService,
            notebook: NotebookService,
            myWords: MyWordsService,
            auth: AuthService,
          ): SyncService =>
            new SyncService(
              db,
              store,
              learn,
              grader,
              quests,
              notebook,
              myWords,
              auth,
              systemClock(() => Date.now()),
            ),
          inject: [
            DATABASE,
            MemoryIdempotencyStore,
            LEARN_SERVICE,
            GRADE_SERVICE,
            QUESTS_SERVICE,
            NOTEBOOK_SERVICE,
            MY_WORDS_SERVICE,
            AUTH_SERVICE,
          ],
        },
        AuthGuard,
        OptionalAuthGuard,
        MemoryIdempotencyStore,
        {
          provide: APP_INTERCEPTOR,
          useFactory: (store: MemoryIdempotencyStore): IdempotencyInterceptor =>
            new IdempotencyInterceptor(store),
          inject: [MemoryIdempotencyStore],
        },
      ],
    };
  }
}
