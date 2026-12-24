# Installation

## npm

```bash
npm install @blackcube/nestjs-resumablejs @blackcube/resumablejs @blackcube/fileprovider
```

Peer dependencies: `@nestjs/common` `^12.1.3`, `@nestjs/platform-express` `^12.1.3`, `@blackcube/resumablejs` `^1.1`,
`@blackcube/fileprovider` `^1.0`. The application runs on Express: the chunk of an upload is a multipart part, read by
Multer (`FileInterceptor`).

The thumbnails of the preview are made by `sharp`, an optional peer of `@blackcube/fileprovider`:

```bash
npm install sharp
```

Without it nothing is resized: an image is previewed as it is stored.

```typescript
import { AbstractResumableController, ResumableModule, type IResumableModuleAsyncOptions, type IResumableModuleOptions } from '@blackcube/nestjs-resumablejs';
```

One entry point, the package root; ES module (`dist/index.es.js`) and CommonJS (`dist/index.cjs`), with their
declarations (`dist/types/`).

## The module

`ResumableModule` is imported once, in the root module. It is global and gives one `ResumableService` (the class of
`@blackcube/resumablejs`) to the application, built on its `FileProvider`.

```typescript
import { FileProvider, FilesystemType } from '@blackcube/fileprovider';
import { ResumableModule } from '@blackcube/nestjs-resumablejs';

const fileProvider = new FileProvider({
    filesystems: {
        '@blfs': { type: FilesystemType.LOCAL, path: '/var/app/files' },
        '@bltmp': { type: FilesystemType.LOCAL, path: '/var/app/runtime' },
    },
});

@Module({
    imports: [
        ResumableModule.forRoot({ fileProvider }),
    ],
    controllers: [
        UploadController,
    ],
})
export class AppModule {}
```

When the `FileProvider` is a provider of the application:

```typescript
ResumableModule.forRootAsync({
    imports: [
        FilesModule,
    ],
    inject: [
        FileProvider,
    ],
    useFactory: (fileProvider: FileProvider): IResumableModuleOptions => {
        return {
            fileProvider,
            thumbnailWidth: 320,
            thumbnailHeight: 240,
        };
    },
}),
```

## Options

| Option | Default | Role |
|---|---|---|
| `fileProvider` | required | the `FileProvider` of the application, with a temporary system (`@bltmp`) among its filesystems |
| `thumbnailWidth` | `200` | the width of the box an image covers, in pixels |
| `thumbnailHeight` | `200` | its height |
| `filetypeIconAlias` | the icons of `@blackcube/fileprovider` | the folder of the file type icons of the application, a folder of the disk written with its last `/`: `<extension>.png`, `file.png` for the others |

## The controller

The application extends `AbstractResumableController` under its path and behind its guards; the four routes are
inherited:

```typescript
import { AbstractResumableController } from '@blackcube/nestjs-resumablejs';

@Controller('upload')
@UseGuards(SessionGuard)
export class UploadController extends AbstractResumableController {}
```

The class is listed among the `controllers` of a module of the application. What each route receives and answers:
[routes.md](routes.md).

## The client

With `@blackcube/aurelia-bridge-resumablejs` on the page, for the controller above:

| Option of `blak-upload` | Value |
|---|---|
| `endpoint` | `/upload` |
| `preview-endpoint` | `/upload/preview?name=__name__` |
| `delete-endpoint` | `/upload/delete?name=__name__` |

`__name__` is replaced by the URL-encoded full name of the file (`%40bltmp%2Fcv.pdf`); the link of a file adds
`&original=1` to its preview.

The requests of the preview are the browser's — the source of an `<img>`, the link of a file, the `fetch` of an SVG:
they carry the cookies of the page, not the headers the client sets on the upload and on the deletion
(`Authorization`…). A guard that reads such a header refuses them: see [routes.md](routes.md), Guards.

## Verifying the installation

A file dropped on the page ends in the folder of `@bltmp` under its clean name, the folder of its chunks gone; the
value of the field reads `@bltmp/<name>`, and the list shows its thumbnail — or the icon of its type.

## Scripts

```bash
npm run build   # dist/: CommonJS, ES module, declarations
npm test        # the routes asked over HTTP, no mock
```

## Tests

The tests need no database, no network beyond the machine and no environment variable: a NestJS application
(`@nestjs/testing`, Express) listens on a local port, on a `FileProvider` of two local folders of a temporary root,
and is asked with `fetch`. 39 tests.

| Reference | Cases |
|---|---|
| what extending gives | the four routes under the path of the controller, its guards on each of them, a route overridden with its own decorators, a name with accents in the headers, `forRootAsync` |
| the Cests of `blackcube/resumable` (`tests/Functional/`) | `ResumableUploadCest` 8, `ResumableDeleteCest` 8, `ResumablePreviewCest` 10, `ResumableFlowCest` 5 |
| `tests/php-resumable.json`, measured on its upload and delete handlers | 59 entries — 47 answers, 11 states of the storage, 1 error raised —, all asked again but the 2 uploads by another method than `POST` |
| `tests/php-resumable-preview.json`, measured on its preview handler, PHP 8.5 and GD 2.3.3 | 97 answers over 22 stored files and six configurations |

A measurement is never edited to make a test pass: where an answer is not the one of the PHP, the test says which
and why, and [routes.md](routes.md) lists it.
