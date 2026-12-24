/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { type IResumableChunk, type IResumableChunkResult, isRefusal, ResumableService } from '@blackcube/resumablejs';
import {
    BadRequestException,
    Body,
    Delete,
    ForbiddenException,
    Get,
    HttpCode,
    HttpStatus,
    Injectable,
    NotFoundException,
    Post,
    Query,
    Res,
    StreamableFile,
    UploadedFile,
    UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ResumableField, ResumableOriginal, ResumableParameter, ResumableRoute } from './resumable.enums';
import type { IResumableResponse, IResumableUploadedFile } from './resumable.interfaces';

/** The fields the test of a chunk cannot go without. */
const TEST_PARAMETERS = [
    ResumableParameter.IDENTIFIER,
    ResumableParameter.FILENAME,
    ResumableParameter.CHUNK_NUMBER,
];

/** The fields the upload of a chunk cannot go without. */
const UPLOAD_PARAMETERS = [
    ResumableParameter.IDENTIFIER,
    ResumableParameter.FILENAME,
    ResumableParameter.CHUNK_NUMBER,
    ResumableParameter.TOTAL_CHUNKS,
];

/**
 * THE ROUTES OF THE RESUMABLE UPLOAD — the `Handlers` of `blackcube/resumable` for a NestJS application on Express. The
 * application extends this controller under its path and behind its guards, and writes nothing else:
 *
 *     @Controller('upload')
 *     @UseGuards(SessionGuard)
 *     export class UploadController extends AbstractResumableController {}
 *
 *   - `GET <path>`: the test of a chunk, from the query — 200 when it is already there, 204 when Resumable.js is to
 *     send it, 400 without `resumableIdentifier`, `resumableFilename` or `resumableChunkNumber`;
 *   - `POST <path>`: a chunk, from a multipart body — the `resumable*` fields and the chunk as `file`. 200 and
 *     `{ complete, finalFilename }`; 400 when a field or the chunk is missing, or when the body is not a multipart one;
 *   - `GET <path>/preview?name=…`: the preview of a stored file — the thumbnail of an image, the image itself with
 *     `original=1`, an SVG as it is, the icon of its type for any other file. 400 without `name`, 404 when the file does
 *     not exist;
 *   - `DELETE <path>/delete?name=…`: a file of the temporary storage, and of nowhere else — 204, the file being there
 *     or not; 403 outside the temporary storage; 400 without `name`.
 *
 * The work is the `ResumableService` of `@blackcube/resumablejs`, that `ResumableModule` provides. A refusal is an
 * exception of NestJS: the filters of the application shape its body. A chunk is read in memory by Multer.
 */
@Injectable()
export abstract class AbstractResumableController {
    constructor(
        protected readonly resumableService: ResumableService,
    ) {
    }

    @Get()
    async testChunk(@Query() query: unknown, @Res({ passthrough: true }) response: IResumableResponse): Promise<void> {
        const chunk = readChunk(query, TEST_PARAMETERS);

        if (chunk === null) {
            throw new BadRequestException();
        }

        response.status(await this.resumableService.handleTestChunk(chunk) === true ? HttpStatus.OK : HttpStatus.NO_CONTENT);
    }

    @Post()
    @HttpCode(HttpStatus.OK)
    @UseInterceptors(FileInterceptor(ResumableField.FILE))
    uploadChunk(@Body() body: unknown, @UploadedFile() file: IResumableUploadedFile | undefined): Promise<IResumableChunkResult> {
        const chunk = readChunk(body, UPLOAD_PARAMETERS);

        if (chunk === null || file === undefined) {
            throw new BadRequestException();
        }

        return this.resumableService.handleUploadChunk(chunk, file.buffer);
    }

    @Get(ResumableRoute.PREVIEW)
    async preview(@Query('name') name: unknown, @Query('original') original: unknown): Promise<StreamableFile> {
        if (typeof name !== 'string' || name === '') {
            throw new BadRequestException();
        }

        const preview = await this.resumableService.handlePreview(name, original === ResumableOriginal.ASKED);

        if (preview === null) {
            throw new NotFoundException();
        }

        return new StreamableFile(preview.stream, {
            type: preview.mimeType,
            disposition: writeHeader(`inline; filename="${preview.filename}"`),
            length: preview.length,
        });
    }

    @Delete(ResumableRoute.DELETE)
    @HttpCode(HttpStatus.NO_CONTENT)
    async deleteTmpFile(@Query('name') name: unknown): Promise<void> {
        if (typeof name !== 'string' || name === '') {
            throw new BadRequestException();
        }

        try {
            await this.resumableService.deleteTmpFile(name);
        } catch (error: unknown) {
            let raised = error;

            // The two refusals the handler of the PHP catches: outside the temporary storage, a path that climbs out.
            if (isRefusal(error) === true) {
                raised = new ForbiddenException(error.message);
            }

            throw raised;
        }
    }
}

/**
 * The chunk the fields of a request tell, as the service reads it; `null` when one of the fields the route cannot go
 * without is not there — or is not a text: a field sent as a list. A field the route can go without is empty.
 */
function readChunk(fields: unknown, required: ResumableParameter[]): IResumableChunk | null {
    const sent = (typeof fields === 'object' && fields !== null ? fields : {}) as Record<string, unknown>;
    const read = (parameter: ResumableParameter): string => {
        const value = sent[parameter];

        return typeof value === 'string' ? value : '';
    };
    const isComplete = required.every((parameter) => {
        return typeof sent[parameter] === 'string';
    });

    return isComplete === false ? null : {
        resumableIdentifier: read(ResumableParameter.IDENTIFIER),
        resumableFilename: read(ResumableParameter.FILENAME),
        resumableChunkNumber: read(ResumableParameter.CHUNK_NUMBER),
        resumableTotalChunks: read(ResumableParameter.TOTAL_CHUNKS),
    };
}

/** The value of a header as the PHP sends it, a name with accents included: its UTF-8 bytes, that Node writes one by
 * one. */
function writeHeader(value: string): string {
    return Buffer.from(value, 'utf8').toString('latin1');
}
