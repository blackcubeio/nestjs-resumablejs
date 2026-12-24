/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import 'reflect-metadata';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { FileProvider, FileProviderAlias, FilesystemType } from '@blackcube/fileprovider';
import { ResumableService } from '@blackcube/resumablejs';
import {
    type CanActivate,
    Controller,
    type DynamicModule,
    type ExecutionContext,
    Get,
    type INestApplication,
    Injectable,
    Module,
    Query,
    type StreamableFile,
    UseGuards,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import sharp from 'sharp';
import { AbstractResumableController } from './abstract-resumable.controller';
import { ResumableField } from './resumable.enums';
import type { IResumableModuleOptions } from './resumable.interfaces';
import { ResumableModule } from './resumable.module';

/**
 * THE ROUTES IN A REAL APPLICATION — NestJS on Express, a controller that extends `AbstractResumableController` under
 * its path and behind its guard, `ResumableModule` on a real `FileProvider` (two local folders of a temporary root),
 * and `fetch`: no mock.
 *
 * Three matters: what the application gets by extending (its path, its guards, the service of the module); the Cests
 * of `blackcube/resumable` (`ResumableUploadCest`, `ResumableDeleteCest`, `ResumablePreviewCest`, `ResumableFlowCest`);
 * and what its handlers were measured to answer — `tests/php-resumable.json` for the upload and the deletion,
 * `tests/php-resumable-preview.json` for the preview, PHP 8.5 and GD 2.3.3. A measurement: never edited to make a test
 * pass; where an answer is not the one of the PHP, the test says which and why.
 */

jest.setTimeout(30000);

const UPLOAD_ENDPOINT = '/upload';
const PREVIEW_ENDPOINT = '/upload/preview';
const DELETE_ENDPOINT = '/upload/delete';

/** The header the guard of the test application refuses a request for. */
const REFUSED_HEADER = 'x-refused';

/** The token the test application provides its `FileProvider` under, for `forRootAsync`. */
const FILE_PROVIDER = 'TEST_FILE_PROVIDER';

/** The fields of a request, in the order they are sent. */
type Fields = Array<[string, string]>;

interface IAnswer {
    status: number;
    headers: Headers;
    contents: Buffer;
    body: string;
}

interface IMeasuredError {
    name: string;
    message: string;
}

interface IMeasuredRequest {
    status?: number;
    headers?: Record<string, string> | [];
    body?: string;
    result?: unknown;
    error?: IMeasuredError;
}

interface IMeasuredContent {
    length: number;
    sha1: string;
    head: string;
    width?: number;
    height?: number;
}

interface IMeasuredPreviewAnswer extends IMeasuredContent {
    status: number;
    headers: Record<string, string> | [];
}

interface IMeasuredPreviewRequest {
    config: string;
    query: Record<string, string> | [];
    answer?: IMeasuredPreviewAnswer;
    error?: IMeasuredError;
}

interface IPreviewMeasurement {
    files: Record<string, string>;
    contents: Record<string, string>;
    icons: Record<string, string>;
    configs: Record<string, { thumbnailWidth: number; thumbnailHeight: number; filetypeIconAlias: string | null }>;
    requests: IMeasuredPreviewRequest[];
}

const measurement = JSON.parse(readFileSync(join(__dirname, '..', 'tests', 'php-resumable.json'), 'utf8')) as {
    requests: Record<string, IMeasuredRequest>;
};

const previewMeasurement = JSON.parse(
    readFileSync(join(__dirname, '..', 'tests', 'php-resumable-preview.json'), 'utf8'),
) as IPreviewMeasurement;

/** The folders of the disk the aliases of the measurement stand for: the ones it names its icons under, and for
 * `@missingIcons/` a folder that does not exist. */
const ICON_FOLDERS: Record<string, string> = {
    '@icons/': 'icons/',
    '@iconsWithoutDefault/': 'icons-without-default/',
    '@missingIcons/': 'missing-icons/',
};

/** The signatures an image starts with, in hexadecimal. */
const SIGNATURES: Record<string, string> = {
    png: '89504e47',
    jpeg: 'ffd8ff',
    gif: '47494638',
    webp: '52494646',
};

/** The guard of the test application: it refuses the requests that carry `x-refused`. */
@Injectable()
class RefusingGuard implements CanActivate {
    canActivate(context: ExecutionContext): boolean {
        const request = context.switchToHttp().getRequest<{ headers: Record<string, unknown> }>();

        return request.headers[REFUSED_HEADER] === undefined;
    }
}

/** What an application writes: its path, its guards — and nothing else. */
@Controller('upload')
@UseGuards(RefusingGuard)
class UploadController extends AbstractResumableController {
}

/** An application that routes the preview its own way: the method it overrides carries its own decorators. */
@Controller('custom')
class CustomController extends AbstractResumableController {
    @Get('thumbnail')
    override preview(@Query('file') name: unknown, @Query('original') original: unknown): Promise<StreamableFile> {
        return super.preview(name, original);
    }
}

/** The module an application provides its `FileProvider` from. */
@Module({})
class FilesModule {
}

/** The test application, listening on a port of the machine. */
class TestApp {
    private constructor(
        private readonly application: INestApplication,
        private readonly origin: string,
    ) {
    }

    static async start(resumableModule: DynamicModule): Promise<TestApp> {
        const testingModule = await Test.createTestingModule({
            imports: [
                resumableModule,
            ],
            controllers: [
                UploadController,
                CustomController,
            ],
        }).compile();
        const application = testingModule.createNestApplication();

        application.useLogger(false);
        await application.listen(0, '127.0.0.1');

        const address = (application.getHttpServer() as Server).address() as AddressInfo;

        return new TestApp(application, `http://127.0.0.1:${address.port}`);
    }

    static startOn(options: IResumableModuleOptions): Promise<TestApp> {
        return TestApp.start(ResumableModule.forRoot(options));
    }

    stop(): Promise<void> {
        return this.application.close();
    }

    /** The service the module gave the application. */
    getService(): unknown {
        return this.application.get(ResumableService);
    }

    get(endpoint: string, fields: Fields = [], headers: Record<string, string> = {}): Promise<IAnswer> {
        const query = new URLSearchParams(fields).toString();

        return this.send('GET', query === '' ? endpoint : `${endpoint}?${query}`, { headers });
    }

    /** The preview of a file by its name, as the Cests ask for it. */
    preview(name: string): Promise<IAnswer> {
        return this.get(PREVIEW_ENDPOINT, [['name', name]]);
    }

    /** A multipart body, the chunk as `file`. */
    post(endpoint: string, fields: Fields, file: Buffer | null, headers: Record<string, string> = {}): Promise<IAnswer> {
        const body = new FormData();

        for (const [name, value] of fields) {
            body.append(name, value);
        }

        if (file !== null) {
            body.append(ResumableField.FILE, new Blob([new Uint8Array(file)]), 'blob');
        }

        return this.send('POST', endpoint, { body, headers });
    }

    /** A `POST` whose body is not a multipart one: the fields as a JSON, under its content type. */
    postJson(endpoint: string, fields: Fields): Promise<IAnswer> {
        return this.send('POST', endpoint, {
            body: JSON.stringify(Object.fromEntries(fields)),
            headers: { 'content-type': 'application/json' },
        });
    }

    delete(uri: string, headers: Record<string, string> = {}): Promise<IAnswer> {
        return this.send('DELETE', uri, { headers });
    }

    /** The deletion of a file by its name, as the Cests ask for it. */
    deleteName(name: string): Promise<IAnswer> {
        return this.delete(`${DELETE_ENDPOINT}?name=${encodeURIComponent(name)}`);
    }

    private async send(method: string, uri: string, init: RequestInit): Promise<IAnswer> {
        const response = await fetch(`${this.origin}${uri}`, { ...init, method });
        const contents = Buffer.from(await response.arrayBuffer());

        return { status: response.status, headers: response.headers, contents, body: contents.toString('utf8') };
    }
}

/** A `FileProvider` on two local folders of a root: `@bltmp` on `tmp`, `@blfs` on `fs`. */
function buildFileProvider(root: string): FileProvider {
    return new FileProvider({
        filesystems: {
            [FileProviderAlias.TMP]: { type: FilesystemType.LOCAL, path: join(root, 'tmp') },
            [FileProviderAlias.FS]: { type: FilesystemType.LOCAL, path: join(root, 'fs') },
        },
    });
}

/** A header of an answer, its bytes read as UTF-8; empty when it is not there. */
function readHeader(answer: IAnswer, name: string): string {
    return Buffer.from(answer.headers.get(name) ?? '', 'latin1').toString('utf8');
}

/** The fields Resumable.js posts with a chunk. */
function listFields(identifier: string, filename: string, chunkNumber: string, chunkSize: string, totalSize: string, totalChunks: string): Fields {
    return [
        ['resumableIdentifier', identifier],
        ['resumableFilename', filename],
        ['resumableChunkNumber', chunkNumber],
        ['resumableChunkSize', chunkSize],
        ['resumableTotalSize', totalSize],
        ['resumableTotalChunks', totalChunks],
    ];
}

/** The fields of the test of a chunk. */
function listTestFields(identifier: string, filename: string, chunkNumber: string): Fields {
    return [
        ['resumableIdentifier', identifier],
        ['resumableFilename', filename],
        ['resumableChunkNumber', chunkNumber],
    ];
}

function without(fields: Fields, name: string): Fields {
    return fields.filter(([known]) => {
        return known !== name;
    });
}

/** `uniqid()` of the PHP, for an identifier no other test has. */
function uniqid(prefix: string): string {
    return `${prefix}${randomBytes(8).toString('hex')}`;
}

/** A content cut in chunks of a size. */
function splitChunks(contents: Buffer, size: number): Buffer[] {
    const chunks: Buffer[] = [];

    for (let position = 0; position < contents.length; position += size) {
        chunks.push(contents.subarray(position, position + size));
    }

    return chunks;
}

/** A file of a Cest, by its kind (`png`, `jpg`, `gif`, `webp`, `svg`, `pdf`, `text`): where the Cest draws an image
 * with GD, the content is the one the PHP drew for the measurement of the preview. */
function readTestContent(kind: string): Buffer {
    return Buffer.from(previewMeasurement.contents[kind], 'hex');
}

/** `sha1()` of the PHP. */
function sha1(contents: Buffer): string {
    return createHash('sha1').update(contents).digest('hex');
}

/** The format of an image, read in its first bytes; `null` when it is none. */
function readFormat(head: string): string | null {
    let format: string | null = null;

    for (const [name, signature] of Object.entries(SIGNATURES)) {
        if (head.startsWith(signature) === true) {
            format = name;
        }
    }

    return format;
}

/** The files and the folders under a folder, a folder with its last `/`, sorted as the measurement sorts them. */
async function listTree(folder: string, relative = ''): Promise<string[]> {
    const tree: string[] = [];

    for (const entry of await readdir(join(folder, relative), { withFileTypes: true })) {
        if (entry.isDirectory() === true) {
            tree.push(`${relative}${entry.name}/`, ...await listTree(folder, `${relative}${entry.name}/`));
        } else {
            tree.push(`${relative}${entry.name}`);
        }
    }

    return tree.sort();
}

/** What differs between two trees: what is only here (`+`), what is only in the PHP (`-`). */
function compareTrees(tree: string[], measured: string[]): string[] {
    const added = tree.filter((entry) => {
        return measured.includes(entry) === false;
    }).map((entry) => {
        return `+${entry}`;
    });
    const removed = measured.filter((entry) => {
        return tree.includes(entry) === false;
    }).map((entry) => {
        return `-${entry}`;
    });

    return [...added, ...removed];
}

/**
 * What differs between an answer and the one the PHP measured. A refusal is compared by its status: its body is the
 * one of the exception of NestJS, that the filters of the application shape, where the PHP answers no body. The
 * content type of the JSON is compared without its case: `charset=utf-8` by Express, `charset=UTF-8` by the PHP.
 */
function compareAnswer(name: string, answer: IAnswer): string[] {
    const measured = measurement.requests[name];
    const headers = measured.headers === undefined || Array.isArray(measured.headers) === true ? {} : measured.headers as Record<string, string>;
    const differences: string[] = [];

    if (answer.status !== measured.status) {
        differences.push(`${name}: status ${answer.status}, the PHP ${measured.status}`);
    } else if (answer.status < 300) {
        if (readHeader(answer, 'content-type').toLowerCase() !== (headers['content-type'] ?? '').toLowerCase()) {
            differences.push(`${name}: content type ${readHeader(answer, 'content-type')}, the PHP ${headers['content-type']}`);
        }
        if (answer.body !== measured.body) {
            differences.push(`${name}: body ${answer.body}, the PHP ${measured.body}`);
        }
    }

    return differences;
}

/** What differs between a value and the one the PHP measured. */
function compareResult(name: string, result: unknown): string[] {
    const measured = measurement.requests[name].result;

    return JSON.stringify(result) === JSON.stringify(measured) ? [] : [`${name}: ${JSON.stringify(result)}, the PHP ${JSON.stringify(measured)}`];
}

/** What differs between a content and what the PHP measured of its own; `exact` asks for it byte for byte. */
async function compareContents(measured: IMeasuredContent, contents: Buffer, exact: boolean): Promise<string[]> {
    const differences: string[] = [];

    if (exact === true) {
        if (sha1(contents) !== measured.sha1 || contents.length !== measured.length) {
            differences.push(`${contents.length} bytes ${sha1(contents)}, the PHP ${measured.length} bytes ${measured.sha1}`);
        }
    } else {
        const format = readFormat(contents.toString('hex'));

        if (format === null || format !== readFormat(measured.head)) {
            differences.push(`format ${format}, head of the PHP ${measured.head}`);
        } else {
            const metadata = await sharp(contents).metadata();

            if (metadata.width !== measured.width || metadata.height !== measured.height) {
                differences.push(`size ${metadata.width}x${metadata.height}, the PHP ${measured.width}x${measured.height}`);
            }
        }
    }

    return differences;
}

describe('A controller that extends AbstractResumableController', () => {
    let root: string;
    let fileProvider: FileProvider;
    let app: TestApp;

    beforeAll(async () => {
        root = await mkdtemp(join(tmpdir(), 'nestjs-resumable-'));
        fileProvider = buildFileProvider(root);
        app = await TestApp.startOn({ fileProvider });
    });

    afterAll(async () => {
        await app.stop();
        await rm(root, { recursive: true, force: true });
    });

    it('answers the four routes under its own path', async () => {
        const identifier = uniqid('routes-');

        const tested = await app.get(UPLOAD_ENDPOINT, listTestFields(identifier, 'routes.txt', '1'));
        expect(tested.status).toBe(204);

        const uploaded = await app.post(UPLOAD_ENDPOINT, listFields(identifier, 'routes.txt', '1', '524288', '6', '1'), Buffer.from('ROUTES'));
        expect(uploaded.status).toBe(200);
        expect(JSON.parse(uploaded.body)).toEqual({ complete: true, finalFilename: 'routes.txt' });

        const previewed = await app.preview('@bltmp/routes.txt');
        expect(previewed.status).toBe(200);
        expect(readHeader(previewed, 'content-type')).toBe('image/png');
        expect(readHeader(previewed, 'content-disposition')).toBe('inline; filename="icon.png"');
        expect(readHeader(previewed, 'content-length')).toBe(String(previewed.contents.length));

        const deleted = await app.deleteName('@bltmp/routes.txt');
        expect(deleted.status).toBe(204);
        expect(await fileProvider.fileExists('@bltmp/routes.txt')).toBe(false);
    });

    it('keeps its guards on the four routes', async () => {
        const refused = { [REFUSED_HEADER]: '1' };
        const identifier = uniqid('guard-');

        await fileProvider.write('@bltmp/guarded.txt', 'GUARDED');

        const answers = [
            await app.get(UPLOAD_ENDPOINT, listTestFields(identifier, 'guard.txt', '1'), refused),
            await app.post(UPLOAD_ENDPOINT, listFields(identifier, 'guard.txt', '1', '524288', '5', '1'), Buffer.from('GUARD'), refused),
            await app.get(PREVIEW_ENDPOINT, [['name', '@bltmp/guarded.txt']], refused),
            await app.delete(`${DELETE_ENDPOINT}?name=${encodeURIComponent('@bltmp/guarded.txt')}`, refused),
        ];

        expect(answers.map((answer) => {
            return answer.status;
        })).toEqual([403, 403, 403, 403]);
        expect(await fileProvider.fileExists('@bltmp/guard.txt')).toBe(false);
        expect(await fileProvider.fileExists('@bltmp/guarded.txt')).toBe(true);
    });

    it('lets the application override a route with its own decorators', async () => {
        await fileProvider.write('@bltmp/custom.txt', 'CUSTOM');

        const overridden = await app.get('/custom/thumbnail', [['file', '@bltmp/custom.txt']]);
        const inherited = await app.get('/custom/preview', [['name', '@bltmp/custom.txt']]);
        const kept = await app.get('/custom', listTestFields(uniqid('custom-'), 'custom.txt', '1'));

        expect(overridden.status).toBe(200);
        expect(readHeader(overridden, 'content-type')).toBe('image/png');
        expect(inherited.status).toBe(404);
        expect(kept.status).toBe(204);
    });

    it('answers a name with accents under its UTF-8 bytes, as the PHP writes it', async () => {
        await fileProvider.write('@blfs/final/été.jpg', readTestContent('jpg'));

        const answer = await app.get(PREVIEW_ENDPOINT, [['name', '@blfs/final/été.jpg'], ['original', '1']]);

        expect(answer.status).toBe(200);
        expect(answer.headers.get('content-disposition')).toBe(Buffer.from('inline; filename="été.jpg"', 'utf8').toString('latin1'));
        expect(answer.contents.equals(readTestContent('jpg'))).toBe(true);
    });

    it('is served by the service the module builds from the providers of the application (forRootAsync)', async () => {
        const measured = previewMeasurement.requests.find((request) => {
            return request.config === 'sized' && JSON.stringify(request.query) === JSON.stringify({ name: '@bltmp/photo.png' });
        })?.answer as IMeasuredPreviewAnswer;
        const filesModule: DynamicModule = {
            module: FilesModule,
            providers: [
                {
                    provide: FILE_PROVIDER,
                    useValue: fileProvider,
                },
            ],
            exports: [
                FILE_PROVIDER,
            ],
        };
        const sized = await TestApp.start(ResumableModule.forRootAsync({
            imports: [
                filesModule,
            ],
            inject: [
                FILE_PROVIDER,
            ],
            useFactory: async (provided: FileProvider): Promise<IResumableModuleOptions> => {
                return { fileProvider: provided, thumbnailWidth: 320, thumbnailHeight: 240 };
            },
        }));

        await fileProvider.write('@bltmp/photo.png', readTestContent('png'));

        const answer = await sized.preview('@bltmp/photo.png');
        const metadata = await sharp(answer.contents).metadata();

        await sized.stop();

        expect(sized.getService()).toBeInstanceOf(ResumableService);
        expect(answer.status).toBe(200);
        expect([metadata.width, metadata.height]).toEqual([measured.width, measured.height]);
    });
});

describe('The Cests of blackcube/resumable', () => {
    let root: string;
    let fileProvider: FileProvider;
    let app: TestApp;

    /** Helper to upload a file and get its final filename. */
    async function uploadFile(testFile: Buffer, filename: string): Promise<string> {
        const answer = await app.post(
            UPLOAD_ENDPOINT,
            listFields(uniqid('cest-'), filename, '1', '524288', String(testFile.length), '1'),
            testFile,
        );

        return (JSON.parse(answer.body) as { finalFilename: string }).finalFilename;
    }

    beforeAll(async () => {
        root = await mkdtemp(join(tmpdir(), 'nestjs-resumable-'));
        fileProvider = buildFileProvider(root);
        app = await TestApp.startOn({ fileProvider });
    });

    afterAll(async () => {
        await app.stop();
        await rm(root, { recursive: true, force: true });
    });

    describe('ResumableUploadCest', () => {
        it('uploads a small file (single chunk)', async () => {
            const answer = await app.post(UPLOAD_ENDPOINT, listFields(uniqid('test-'), 'small.txt', '1', '524288', '1024', '1'), randomBytes(1024));
            const response = JSON.parse(answer.body) as { complete: unknown; finalFilename: unknown };

            expect(answer.status).toBe(200);
            expect(response.complete).toBe(true);
            expect(typeof response.finalFilename).toBe('string');
        });

        it('uploads a large file (multiple chunks)', async () => {
            const identifier = uniqid('multi-');
            const chunks = splitChunks(randomBytes(1500), 512);

            for (const [index, chunk] of chunks.entries()) {
                const answer = await app.post(
                    UPLOAD_ENDPOINT,
                    listFields(identifier, 'large.bin', String(index + 1), '512', '1500', String(chunks.length)),
                    chunk,
                );

                expect(answer.status).toBe(200);
                expect((JSON.parse(answer.body) as { complete: unknown }).complete).toBe(index + 1 === chunks.length);
            }
        });

        it('tests the existence of a chunk (GET for resume)', async () => {
            const identifier = uniqid('resume-');
            const chunks = splitChunks(randomBytes(1000), 400);

            expect((await app.get(UPLOAD_ENDPOINT, listTestFields(identifier, 'test.txt', '1'))).status).toBe(204);

            const answer = await app.post(UPLOAD_ENDPOINT, listFields(identifier, 'test.txt', '1', '400', '1000', String(chunks.length)), chunks[0]);
            expect(answer.status).toBe(200);
            expect((JSON.parse(answer.body) as { complete: unknown }).complete).toBe(false);

            expect((await app.get(UPLOAD_ENDPOINT, listTestFields(identifier, 'test.txt', '1'))).status).toBe(200);
            expect((await app.get(UPLOAD_ENDPOINT, listTestFields(identifier, 'test.txt', '2'))).status).toBe(204);
        });

        it('answers 400 to missing parameters', async () => {
            expect((await app.get(UPLOAD_ENDPOINT)).status).toBe(400);
        });

        it('sanitizes the filename (path traversal in filename)', async () => {
            const answer = await app.post(UPLOAD_ENDPOINT, listFields(uniqid('sanitize-'), '../../../etc/passwd', '1', '524288', '100', '1'), randomBytes(100));
            const finalFilename = (JSON.parse(answer.body) as { finalFilename: string }).finalFilename;

            expect(answer.status).toBe(200);
            expect(finalFilename.includes('..')).toBe(false);
            expect(finalFilename.includes('/')).toBe(false);
        });

        it('answers 400 to an upload without file', async () => {
            const answer = await app.post(UPLOAD_ENDPOINT, listFields(uniqid('nofile-'), 'test.txt', '1', '524288', '100', '1'), null);

            expect(answer.status).toBe(400);
        });

        it('ignores a duplicate chunk', async () => {
            const fields = listFields(uniqid('dup-'), 'dup.txt', '1', '524288', '100', '1');
            const testFile = randomBytes(100);

            const first = await app.post(UPLOAD_ENDPOINT, fields, testFile);
            expect(first.status).toBe(200);
            expect((JSON.parse(first.body) as { complete: unknown }).complete).toBe(true);

            expect((await app.post(UPLOAD_ENDPOINT, fields, testFile)).status).toBe(200);
        });

        it('answers 400 to a body that is not a multipart one', async () => {
            const answer = await app.postJson(UPLOAD_ENDPOINT, listFields(uniqid('json-'), 'test.txt', '1', '524288', '100', '1'));

            expect(answer.status).toBe(400);
        });
    });

    describe('ResumableDeleteCest', () => {
        it('deletes a temporary file from @bltmp', async () => {
            const name = `@bltmp/${await uploadFile(randomBytes(100), 'todelete.txt')}`;

            expect((await app.preview(name)).status).toBe(200);
            expect((await app.deleteName(name)).status).toBe(204);
            expect((await app.preview(name)).status).toBe(404);
        });

        it('cannot delete @blfs files (forbidden)', async () => {
            expect((await app.deleteName('@blfs/protected.txt')).status).toBe(403);
        });

        it('answers 204 to a non-existent file (idempotent)', async () => {
            expect((await app.deleteName('@bltmp/notfound.txt')).status).toBe(204);
        });

        it('answers 400 without the name parameter', async () => {
            expect((await app.delete(DELETE_ENDPOINT)).status).toBe(400);
        });

        it('answers 400 to an empty name', async () => {
            expect((await app.delete(`${DELETE_ENDPOINT}?name=`)).status).toBe(400);
        });

        it('blocks a path traversal', async () => {
            expect((await app.deleteName('@bltmp/../outside.txt')).status).toBe(403);
        });

        it('deletes an image file', async () => {
            const name = `@bltmp/${await uploadFile(readTestContent('png'), 'photo.png')}`;

            expect((await app.preview(name)).status).toBe(200);
            expect((await app.deleteName(name)).status).toBe(204);
            expect((await app.preview(name)).status).toBe(404);
        });

        it('deletes the same file several times (idempotent)', async () => {
            const name = `@bltmp/${await uploadFile(randomBytes(50), 'multi.txt')}`;

            expect((await app.deleteName(name)).status).toBe(204);
            expect((await app.deleteName(name)).status).toBe(204);
            expect((await app.deleteName(name)).status).toBe(204);
        });
    });

    describe('ResumablePreviewCest', () => {
        it('previews a PNG image from @bltmp', async () => {
            const answer = await app.preview(`@bltmp/${await uploadFile(readTestContent('png'), 'test.png')}`);

            expect(answer.status).toBe(200);
            expect(readHeader(answer, 'content-type')).toBe('image/png');
        });

        it('previews a JPEG image from @bltmp', async () => {
            const answer = await app.preview(`@bltmp/${await uploadFile(readTestContent('jpg'), 'photo.jpg')}`);

            expect(answer.status).toBe(200);
            expect(readHeader(answer, 'content-type')).toBe('image/jpeg');
        });

        it('previews with the original=1 parameter', async () => {
            const image = readTestContent('png');
            const finalFilename = await uploadFile(image, 'big.png');
            const answer = await app.get(PREVIEW_ENDPOINT, [['name', `@bltmp/${finalFilename}`], ['original', '1']]);

            expect(answer.status).toBe(200);
            expect(readHeader(answer, 'content-type')).toBe('image/png');
            expect(answer.contents.equals(image)).toBe(true);
        });

        it('previews an SVG file (streamed directly)', async () => {
            const svg = readTestContent('svg');
            const answer = await app.preview(`@bltmp/${await uploadFile(svg, 'icon.svg')}`);

            expect(answer.status).toBe(200);
            expect(readHeader(answer, 'content-type')).toBe('image/svg+xml');
            expect(answer.contents.equals(svg)).toBe(true);
        });

        it('answers an icon for a non-image file', async () => {
            const answer = await app.preview(`@bltmp/${await uploadFile(Buffer.from('%PDF-1.4 fake pdf content'), 'doc.pdf')}`);

            expect(answer.status).toBe(200);
            expect(readHeader(answer, 'content-type')).toBe('image/png');
        });

        it('answers an icon for a text file', async () => {
            const answer = await app.preview(`@bltmp/${await uploadFile(Buffer.from('Some text content'), 'readme.txt')}`);

            expect(answer.status).toBe(200);
            expect(readHeader(answer, 'content-type')).toBe('image/png');
        });

        it('answers 404 to a non-existent file', async () => {
            expect((await app.preview('@bltmp/notfound.jpg')).status).toBe(404);
        });

        it('answers 400 without the name parameter', async () => {
            expect((await app.get(PREVIEW_ENDPOINT)).status).toBe(400);
        });

        it('answers 400 to an empty name', async () => {
            expect((await app.preview('')).status).toBe(400);
        });

        it('previews a GIF image', async () => {
            expect((await app.preview(`@bltmp/${await uploadFile(readTestContent('gif'), 'animation.gif')}`)).status).toBe(200);
        });
    });

    describe('ResumableFlowCest', () => {
        it('goes through the complete flow: upload, preview, delete', async () => {
            const testFile = readTestContent('png');
            const uploaded = await app.post(UPLOAD_ENDPOINT, listFields(uniqid('flow-'), 'flow.png', '1', '524288', String(testFile.length), '1'), testFile);
            const response = JSON.parse(uploaded.body) as { complete: unknown; finalFilename: string };
            const name = `@bltmp/${response.finalFilename}`;

            expect(uploaded.status).toBe(200);
            expect(response.complete).toBe(true);
            expect(response.finalFilename).not.toBe('');
            expect((await fileProvider.read(name)).equals(testFile)).toBe(true);

            const previewed = await app.preview(name);
            expect(previewed.status).toBe(200);
            expect(readHeader(previewed, 'content-type')).toBe('image/png');

            expect((await app.deleteName(name)).status).toBe(204);
            expect((await app.preview(name)).status).toBe(404);
        });

        it('goes through a multi-chunk upload flow', async () => {
            const testFile = randomBytes(1200);
            const identifier = uniqid('multi-flow-');
            const chunks = splitChunks(testFile, 500);
            let finalFilename: string | null = null;

            for (const [index, chunk] of chunks.entries()) {
                const answer = await app.post(
                    UPLOAD_ENDPOINT,
                    listFields(identifier, 'largefile.bin', String(index + 1), '500', '1200', String(chunks.length)),
                    chunk,
                );
                const response = JSON.parse(answer.body) as { complete: unknown; finalFilename: string | null };

                expect(answer.status).toBe(200);

                if (response.complete === true) {
                    finalFilename = response.finalFilename;
                }
            }

            const name = `@bltmp/${finalFilename}`;

            expect(finalFilename).not.toBeNull();
            expect((await fileProvider.read(name)).equals(testFile)).toBe(true);
            expect((await app.preview(name)).status).toBe(200);
            expect((await app.deleteName(name)).status).toBe(204);
        });

        it('resumes an interrupted upload (test chunk existence via GET)', async () => {
            const identifier = uniqid('resume-flow-');
            const chunks = splitChunks(randomBytes(1000), 400);
            let response: { complete: unknown; finalFilename: unknown } = { complete: null, finalFilename: null };

            const first = await app.post(UPLOAD_ENDPOINT, listFields(identifier, 'resume.bin', '1', '400', '1000', String(chunks.length)), chunks[0]);
            expect(first.status).toBe(200);
            expect((JSON.parse(first.body) as { complete: unknown }).complete).toBe(false);

            expect((await app.get(UPLOAD_ENDPOINT, listTestFields(identifier, 'resume.bin', '1'))).status).toBe(200);
            expect((await app.get(UPLOAD_ENDPOINT, listTestFields(identifier, 'resume.bin', '2'))).status).toBe(204);

            for (const [index, chunk] of chunks.entries()) {
                if (index > 0) {
                    const answer = await app.post(
                        UPLOAD_ENDPOINT,
                        listFields(identifier, 'resume.bin', String(index + 1), '400', '1000', String(chunks.length)),
                        chunk,
                    );

                    expect(answer.status).toBe(200);
                    response = JSON.parse(answer.body) as { complete: unknown; finalFilename: unknown };
                }
            }

            expect(response.complete).toBe(true);
            expect(typeof response.finalFilename).toBe('string');
            expect(response.finalFilename).not.toBe('');
        });

        it('uploads multiple files sequentially', async () => {
            const uploadedFiles: string[] = [];

            for (const [name, kind] of [['image1.png', 'png'], ['document.txt', 'text'], ['image2.jpg', 'jpg']]) {
                const testFile = readTestContent(kind);
                const answer = await app.post(UPLOAD_ENDPOINT, listFields(uniqid('multi-'), name, '1', '524288', String(testFile.length), '1'), testFile);
                const response = JSON.parse(answer.body) as { complete: unknown; finalFilename: string };

                expect(answer.status).toBe(200);
                expect(response.complete).toBe(true);

                uploadedFiles.push(response.finalFilename);
            }

            for (const filename of uploadedFiles) {
                expect((await app.preview(`@bltmp/${filename}`)).status).toBe(200);
            }

            for (const filename of uploadedFiles) {
                expect((await app.deleteName(`@bltmp/${filename}`)).status).toBe(204);
            }
        });

        it('uploads an SVG and previews it under the SVG content type', async () => {
            const svgFile = readTestContent('svg');
            const uploaded = await app.post(UPLOAD_ENDPOINT, listFields(uniqid('svg-'), 'logo.svg', '1', '524288', String(svgFile.length), '1'), svgFile);
            const finalFilename = (JSON.parse(uploaded.body) as { finalFilename: string }).finalFilename;
            const answer = await app.preview(`@bltmp/${finalFilename}`);

            expect(uploaded.status).toBe(200);
            expect(answer.status).toBe(200);
            expect(readHeader(answer, 'content-type')).toBe('image/svg+xml');
        });
    });
});

describe('The routes against the measurement of the PHP', () => {
    let root: string;

    beforeEach(async () => {
        root = await mkdtemp(join(tmpdir(), 'nestjs-resumable-'));
    });

    afterEach(async () => {
        await rm(root, { recursive: true, force: true });
    });

    it('answers the upload as the handler of the PHP answers it', async () => {
        const fileProvider = buildFileProvider(root);
        const app = await TestApp.startOn({ fileProvider });
        const differences: string[] = [];
        const listFieldsOf = (identifier: string, filename: string, chunkNumber: string, totalChunks: string): Fields => {
            return listFields(identifier, filename, chunkNumber, '524288', '100', totalChunks);
        };
        const readText = async (path: string): Promise<string> => {
            return (await fileProvider.read(path)).toString('utf8');
        };
        const listTmp = (): Promise<string[]> => {
            return listTree(join(root, 'tmp'));
        };

        for (const [name, fields] of [
            ['testWithoutParameters', []],
            ['testWithoutIdentifier', without(listTestFields('r-1', 'test.txt', '1'), 'resumableIdentifier')],
            ['testWithoutFilename', without(listTestFields('r-1', 'test.txt', '1'), 'resumableFilename')],
            ['testWithoutChunkNumber', without(listTestFields('r-1', 'test.txt', '1'), 'resumableChunkNumber')],
            // An identifier sent as a list (`resumableIdentifier[]`): no identifier.
            ['testIdentifierAsList', [['resumableIdentifier[]', 'r-1'], ...without(listTestFields('r-1', 'test.txt', '1'), 'resumableIdentifier')]],
            ['testAbsent', listTestFields('r-1', 'test.txt', '1')],
        ] as Array<[string, Fields]>) {
            differences.push(...compareAnswer(name, await app.get(UPLOAD_ENDPOINT, fields)));
        }

        differences.push(...compareAnswer('uploadFirstOfTwo', await app.post(UPLOAD_ENDPOINT, listFieldsOf('r-1', 'test.txt', '1', '2'), Buffer.from('FIRST-'))));

        for (const [name, fields] of [
            ['testPresent', listTestFields('r-1', 'test.txt', '1')],
            ['testSecondAbsent', listTestFields('r-1', 'test.txt', '2')],
            ['testChunkNumberNotANumber', listTestFields('r-1', 'test.txt', 'abc')],
            ['testChunkNumberWithText', listTestFields('r-1', 'test.txt', '1abc')],
            ['testEmptyIdentifier', listTestFields('', 'test.txt', '1')],
            ['testEmptyFilename', listTestFields('r-1', '', '1')],
        ] as Array<[string, Fields]>) {
            differences.push(...compareAnswer(name, await app.get(UPLOAD_ENDPOINT, fields)));
        }

        differences.push(...compareAnswer('uploadFirstAgainIsIgnored', await app.post(UPLOAD_ENDPOINT, listFieldsOf('r-1', 'test.txt', '1', '2'), Buffer.from('CHANGED'))));
        differences.push(...compareResult('uploadFirstAgainIsIgnoredContent', await readText('@bltmp/r-1/test.txt.part1')));

        differences.push(...compareAnswer('uploadSecondOfTwo', await app.post(UPLOAD_ENDPOINT, listFieldsOf('r-1', 'test.txt', '2', '2'), Buffer.from('SECOND'))));
        differences.push(...compareResult('uploadSecondOfTwoContent', await readText('@bltmp/test.txt')));
        differences.push(...compareResult('uploadSecondOfTwoTree', await listTmp()));

        differences.push(...compareAnswer('uploadSingle', await app.post(UPLOAD_ENDPOINT, listFieldsOf('r-2', 'small.txt', '1', '1'), Buffer.from('SMALL'))));
        differences.push(...compareAnswer('uploadSingleAgain', await app.post(UPLOAD_ENDPOINT, listFieldsOf('r-2', 'small.txt', '1', '1'), Buffer.from('AGAIN'))));
        differences.push(...compareResult('uploadSingleAgainContent', await readText('@bltmp/small.txt')));

        differences.push(...compareAnswer('uploadDirtyFilename', await app.post(UPLOAD_ENDPOINT, listFieldsOf('r-3', '../../../etc/passwd', '1', '1'), Buffer.from('PASSWD'))));

        differences.push(...compareAnswer('uploadSpacedFilename', await app.post(UPLOAD_ENDPOINT, listFieldsOf('r-4', 'my photo (1).jpg', '1', '2'), Buffer.from('PHOTO'))));
        differences.push(...compareAnswer('testSpacedFilename', await app.get(UPLOAD_ENDPOINT, listTestFields('r-4', 'my photo (1).jpg', '1'))));
        differences.push(...compareAnswer('testSpacedFilenameClean', await app.get(UPLOAD_ENDPOINT, listTestFields('r-4', 'my_photo_1_.jpg', '1'))));
        differences.push(...compareResult('uploadSpacedFilenameTree', await listTmp()));

        differences.push(...compareAnswer('uploadWithoutFile', await app.post(UPLOAD_ENDPOINT, listFieldsOf('r-5', 'test.txt', '1', '1'), null)));

        for (const [name, field] of [
            ['uploadWithoutIdentifier', 'resumableIdentifier'],
            ['uploadWithoutFilename', 'resumableFilename'],
            ['uploadWithoutChunkNumber', 'resumableChunkNumber'],
            ['uploadWithoutTotalChunks', 'resumableTotalChunks'],
        ]) {
            differences.push(...compareAnswer(name, await app.post(UPLOAD_ENDPOINT, without(listFieldsOf('r-5', 'test.txt', '1', '1'), field), Buffer.from('X'))));
        }

        differences.push(...compareAnswer(
            'uploadWithoutChunkSize',
            await app.post(UPLOAD_ENDPOINT, without(listFieldsOf('r-6', 'nosize.txt', '1', '1'), 'resumableChunkSize'), Buffer.from('NOSIZE')),
        ));

        // A body PHP does not parse: one that is not a multipart one.
        differences.push(...compareAnswer('uploadUnparsedBody', await app.postJson(UPLOAD_ENDPOINT, listFieldsOf('r-5', 'test.txt', '1', '1'))));
        differences.push(...compareAnswer('uploadEmptyBody', await app.post(UPLOAD_ENDPOINT, [], Buffer.from('X'))));

        for (const [name, fields, contents] of [
            ['uploadTotalChunksZero', listFieldsOf('r-7', 'zero.txt', '1', '0'), 'ZERO'],
            ['uploadTotalChunksNotANumber', listFieldsOf('r-8', 'nan.txt', '1', 'abc'), 'NAN'],
            ['uploadChunkBeyondTotal', listFieldsOf('r-9', 'beyond.txt', '5', '1'), 'BEYOND'],
            ['uploadChunkNumberNotANumber', listFieldsOf('r-10', 'zeroth.txt', 'abc', '1'), 'ZEROTH'],
            ['uploadEmptyChunk', listFieldsOf('r-11', 'void.txt', '1', '1'), ''],
        ] as Array<[string, Fields, string]>) {
            differences.push(...compareAnswer(name, await app.post(UPLOAD_ENDPOINT, fields, Buffer.from(contents))));
        }

        differences.push(...compareResult('uploadEmptyChunkSize', await fileProvider.fileSize('@bltmp/void.txt')));

        // `uploadByPut` and `uploadByDeleteWithoutBody` of the measurement are not asked: the PHP uploads under any
        // method that is not GET, the controller routes POST alone — its `put.txt` is not in the tree here.
        const measuredTree = (measurement.requests.uploadTree.result as string[]).filter((entry) => {
            return entry !== 'put.txt';
        });
        const tree = await listTmp();

        // A name cleaned to nothing: the PHP lets the `UnableToWriteFile` of the assembly through to the error handler
        // of the application; the error goes to the filters of NestJS here, a 500.
        const nothing = await app.post(UPLOAD_ENDPOINT, listFieldsOf('r-13', '....', '1', '1'), Buffer.from('NOTHING'));
        const measuredTreeAfter = (measurement.requests.uploadFilenameCleanedToNothingTree.result as string[]).filter((entry) => {
            return entry !== 'put.txt';
        });
        const treeAfter = await listTmp();

        await app.stop();

        expect(Object.keys(measurement.requests).length).toBe(59);
        expect(measurement.requests.uploadFilenameCleanedToNothing.error?.name).toBe('UnableToWriteFile');
        expect(nothing.status).toBe(500);
        // A chunk number that is no number (`abc`): the PHP casts it to 0 and leaves `part0`, `@blackcube/resumablejs`
        // reads it with `parseInt` and leaves `partNaN`. The answers are the same, the chunk left behind is not named
        // the same.
        expect(compareTrees(tree, measuredTree)).toEqual(['+r-10/zeroth.txt.partNaN', '-r-10/zeroth.txt.part0']);
        expect(compareTrees(treeAfter, measuredTreeAfter)).toEqual(['+r-10/zeroth.txt.partNaN', '-r-10/zeroth.txt.part0']);
        expect(differences).toEqual([]);
    });

    it('answers the deletion as the handler of the PHP answers it', async () => {
        const fileProvider = buildFileProvider(root);
        const app = await TestApp.startOn({ fileProvider });
        const differences: string[] = [];

        await fileProvider.write('@bltmp/todelete.txt', 'x');
        await fileProvider.write('@bltmp/sub/file.txt', 'x');
        await fileProvider.write('@blfs/protected.txt', 'x');

        differences.push(...compareAnswer('deleteExisting', await app.deleteName('@bltmp/todelete.txt')));
        differences.push(...compareResult('deleteExistingGone', await fileProvider.fileExists('@bltmp/todelete.txt')));
        differences.push(...compareAnswer('deleteAgain', await app.deleteName('@bltmp/todelete.txt')));
        differences.push(...compareAnswer('deleteMissing', await app.deleteName('@bltmp/notfound.txt')));
        differences.push(...compareAnswer('deleteWithoutName', await app.delete(DELETE_ENDPOINT)));
        differences.push(...compareAnswer('deleteEmptyName', await app.delete(`${DELETE_ENDPOINT}?name=`)));
        differences.push(...compareAnswer('deleteOtherAlias', await app.deleteName('@blfs/protected.txt')));
        differences.push(...compareResult('deleteOtherAliasKept', await fileProvider.fileExists('@blfs/protected.txt')));

        for (const [name, path] of [
            ['deleteClimbingOut', '@bltmp/../outside.txt'],
            ['deleteWithoutAlias', 'todelete.txt'],
            ['deleteAliasAlone', '@bltmp'],
            ['deleteUnknownAlias', '@unknown/file.txt'],
            ['deleteInSubfolder', '@bltmp/sub/file.txt'],
        ]) {
            differences.push(...compareAnswer(name, await app.deleteName(path)));
        }

        differences.push(...compareResult('deleteInSubfolderGone', await fileProvider.fileExists('@bltmp/sub/file.txt')));

        await app.stop();

        // What `deleteTmpFile` of `@blackcube/resumablejs` decides otherwise than the PHP, the measurement left as it
        // was taken: the alias alone names no file and nothing is refused, where the PHP refuses it; a file in a
        // sub-folder of the temporary storage is refused and kept, where the PHP deletes it.
        expect(differences).toEqual([
            'deleteAliasAlone: status 204, the PHP 403',
            'deleteInSubfolder: status 403, the PHP 204',
            'deleteInSubfolderGone: true, the PHP false',
        ]);
    });

    /**
     * The 97 requests `ResumablePreviewHandler` was measured on, over 22 stored files and six configurations (the size
     * of a thumbnail, the folder of the file type icons), asked again to the route of the preview. What is compared:
     * the status; under a 200, the content type, the disposition and the length told as they are, a content that comes
     * as it is stored and an icon byte for byte, a thumbnail by its format and its size.
     *
     * Two answers are not the ones of the PHP, and the measurement is left as it was taken: where the PHP raises (the
     * thumbnail of a text named as an image) the error goes to the filters of NestJS, a 500; where the folder of the
     * icons of the application has neither the icon of the extension nor `file.png`, the PHP answers 404 and the route
     * the icon of `@blackcube/fileprovider` — the one the PHP was measured to answer to the same request without a
     * folder of icons.
     */
    it('answers the preview as the handler of the PHP answers it', async () => {
        const fileProvider = buildFileProvider(root);
        const apps = new Map<string, TestApp>();
        const untouched = [...Object.values(previewMeasurement.contents), ...Object.values(previewMeasurement.icons)].map((written) => {
            return sha1(Buffer.from(written, 'hex'));
        });
        const differences: string[] = [];
        let raisedByPhp = 0;
        let withoutIcon = 0;

        for (const [path, kind] of Object.entries(previewMeasurement.files)) {
            await fileProvider.write(path, Buffer.from(previewMeasurement.contents[kind], 'hex'));
        }

        for (const [path, written] of Object.entries(previewMeasurement.icons)) {
            await mkdir(dirname(join(root, path)), { recursive: true });
            await writeFile(join(root, path), Buffer.from(written, 'hex'));
        }

        for (const [name, config] of Object.entries(previewMeasurement.configs)) {
            const options: IResumableModuleOptions = {
                fileProvider,
                thumbnailWidth: config.thumbnailWidth,
                thumbnailHeight: config.thumbnailHeight,
            };

            if (config.filetypeIconAlias !== null) {
                options.filetypeIconAlias = join(root, ICON_FOLDERS[config.filetypeIconAlias]) + '/';
            }

            apps.set(name, await TestApp.startOn(options));
        }

        for (const [index, measured] of previewMeasurement.requests.entries()) {
            const label = `#${index} ${measured.config} ${JSON.stringify(measured.query)}`;
            const query = Array.isArray(measured.query) === true ? {} : measured.query as Record<string, string>;
            const answer = await (apps.get(measured.config) as TestApp).get(PREVIEW_ENDPOINT, Object.entries(query));
            const found: string[] = [];

            if (measured.error !== undefined) {
                raisedByPhp += 1;

                if (answer.status !== 500) {
                    found.push(`status ${answer.status}, a 500 where the PHP raises`);
                }
            } else {
                const isStored = previewMeasurement.files[query.name ?? ''] !== undefined;
                const hasFolder = previewMeasurement.configs[measured.config].filetypeIconAlias !== null;
                let expected = measured.answer as IMeasuredPreviewAnswer;

                if (hasFolder === true && isStored === true && expected.status === 404) {
                    withoutIcon += 1;
                    expected = previewMeasurement.requests.find((other) => {
                        return other.config === 'default' && JSON.stringify(other.query) === JSON.stringify(measured.query);
                    })?.answer as IMeasuredPreviewAnswer;
                }

                const headers = Array.isArray(expected.headers) === true ? {} : expected.headers as Record<string, string>;

                if (answer.status !== expected.status) {
                    found.push(`status ${answer.status}, the PHP ${expected.status}`);
                } else if (answer.status === 200) {
                    const exact = untouched.includes(expected.sha1) === true || headers['content-length'] !== undefined;

                    found.push(...await compareContents(expected, answer.contents, exact));

                    for (const name of ['content-type', 'content-disposition', 'content-length']) {
                        if (readHeader(answer, name) !== (headers[name] ?? '')) {
                            found.push(`${name} ${readHeader(answer, name)}, the PHP ${headers[name]}`);
                        }
                    }
                }
            }

            differences.push(...found.map((difference) => {
                return `${label}: ${difference}`;
            }));
        }

        for (const app of apps.values()) {
            await app.stop();
        }

        expect(previewMeasurement.requests.length).toBe(97);
        expect(raisedByPhp).toBe(1);
        expect(withoutIcon).toBe(6);
        expect(differences).toEqual([]);
    });
});
