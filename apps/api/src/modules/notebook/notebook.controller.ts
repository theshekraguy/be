import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CursorQuery,
  DeleteNoteRequest,
  NoteListQuery,
  NoteSearchQuery,
  UpsertNoteFolderRequest,
  UpsertNoteRequest,
  Uuid,
  type DeleteNoteFolderResponse,
  type Note,
  type NoteFolder,
  type NoteFolderListResponse,
  type NoteListResponse,
  type NoteRevisionListResponse,
  type NoteWriteResponse,
} from '@boro/schemas';
import { Idempotent } from '../../common/decorators/idempotent.decorator.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { AuthGuard, CurrentLearner } from '../auth/auth.guard.js';
import type { AuthenticatedLearner } from '../auth/auth.service.js';
import type { NotebookService } from './notebook.service.js';
import { NOTEBOOK_SERVICE } from './notebook.tokens.js';

/**
 * The Notebook (খাতা) — `03 RV-7`, `06 §7.6`, T-047a (AQ35).
 *
 * The device names every note and folder, so a create and an edit are the same `PUT`,
 * and the same request can be replayed from the offline outbox (`05 §8.2`). Every
 * mutation requires `Idempotency-Key` (`05 §4.3`): it awards nothing, but a replay must
 * not keep a losing body twice. Static routes (`search`, `folders`) are declared before
 * `:noteId`; the router prefers them either way.
 */
@ApiTags('notebook')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller({ path: 'notes', version: '1' })
export class NotebookController {
  constructor(@Inject(NOTEBOOK_SERVICE) private readonly notebook: NotebookService) {}

  @Get()
  @ApiOperation({ summary: "The learner's notes, newest-updated first" })
  async list(
    @CurrentLearner() learner: AuthenticatedLearner,
    @Query(new ZodValidationPipe(NoteListQuery)) query: NoteListQuery,
  ): Promise<NoteListResponse> {
    return this.notebook.list(learner.userId, query);
  }

  @Get('search')
  @ApiOperation({ summary: "Full-text search over the learner's own notes" })
  async search(
    @CurrentLearner() learner: AuthenticatedLearner,
    @Query(new ZodValidationPipe(NoteSearchQuery)) query: NoteSearchQuery,
  ): Promise<NoteListResponse> {
    return this.notebook.search(learner.userId, query);
  }

  @Get('folders')
  @ApiOperation({ summary: "The learner's note folders, in order" })
  async folders(@CurrentLearner() learner: AuthenticatedLearner): Promise<NoteFolderListResponse> {
    return this.notebook.folders(learner.userId);
  }

  @Put('folders/:folderId')
  @Idempotent()
  @ApiOperation({ summary: 'Create a folder under the device id, or rename / reorder it' })
  async upsertFolder(
    @CurrentLearner() learner: AuthenticatedLearner,
    @Param('folderId', new ZodValidationPipe(Uuid)) folderId: string,
    @Body(new ZodValidationPipe(UpsertNoteFolderRequest)) body: UpsertNoteFolderRequest,
  ): Promise<NoteFolder> {
    return this.notebook.upsertFolder(learner.userId, folderId, body);
  }

  @Delete('folders/:folderId')
  @HttpCode(200)
  @Idempotent()
  @ApiOperation({ summary: 'Delete a folder; its notes move to no folder' })
  async deleteFolder(
    @CurrentLearner() learner: AuthenticatedLearner,
    @Param('folderId', new ZodValidationPipe(Uuid)) folderId: string,
  ): Promise<DeleteNoteFolderResponse> {
    return this.notebook.deleteFolder(learner.userId, folderId);
  }

  @Get(':noteId')
  @ApiOperation({ summary: 'One note, whole' })
  async get(
    @CurrentLearner() learner: AuthenticatedLearner,
    @Param('noteId', new ZodValidationPipe(Uuid)) noteId: string,
  ): Promise<Note> {
    return this.notebook.get(learner.userId, noteId);
  }

  @Get(':noteId/revisions')
  @ApiOperation({ summary: 'Bodies kept when another device’s edit won, newest first' })
  async revisions(
    @CurrentLearner() learner: AuthenticatedLearner,
    @Param('noteId', new ZodValidationPipe(Uuid)) noteId: string,
    @Query(new ZodValidationPipe(CursorQuery)) query: CursorQuery,
  ): Promise<NoteRevisionListResponse> {
    return this.notebook.revisions(learner.userId, noteId, query);
  }

  @Put(':noteId')
  @Idempotent()
  @ApiOperation({ summary: 'Create a note under the device id, or edit it field by field' })
  async upsert(
    @CurrentLearner() learner: AuthenticatedLearner,
    @Param('noteId', new ZodValidationPipe(Uuid)) noteId: string,
    @Body(new ZodValidationPipe(UpsertNoteRequest)) body: UpsertNoteRequest,
  ): Promise<NoteWriteResponse> {
    return this.notebook.upsert(learner.userId, noteId, body);
  }

  @Delete(':noteId')
  @HttpCode(200)
  @Idempotent()
  @ApiOperation({ summary: 'Soft-delete a note at the time the learner deleted it' })
  async remove(
    @CurrentLearner() learner: AuthenticatedLearner,
    @Param('noteId', new ZodValidationPipe(Uuid)) noteId: string,
    @Body(new ZodValidationPipe(DeleteNoteRequest)) body: DeleteNoteRequest,
  ): Promise<NoteWriteResponse> {
    return this.notebook.remove(learner.userId, noteId, body);
  }
}
