# nestjs-resumablejs — Integration

## Split

- Package: `ResumableModule` (the provider of `ResumableService`), `AbstractResumableController` (the four routes). No
  `@Controller`, no global state.
- `@blackcube/resumablejs`: `ResumableService` — the chunks, the assembly, the preview, the deletion —,
  `ResumableError`, `isRefusal`, `cleanFilename`.
- `@blackcube/fileprovider`: the temporary system (`@bltmp`), local or S3; the thumbnails (`sharp`); the file type
  icons.
- Application: builds its `FileProvider`; imports the module once; extends the controller under its path and its
  guards and lists it among its `controllers`; moves the files it keeps out of `@bltmp`; shapes the refusals with
  its filters.

## Installation

```bash
npm install @blackcube/nestjs-resumablejs @blackcube/resumablejs @blackcube/fileprovider
```

Peers (`package.json:52-57`): `@nestjs/common` ^12.1.3, `@nestjs/platform-express` ^12.1.3 (Express and Multer),
`@blackcube/resumablejs` ^1.1, `@blackcube/fileprovider` ^1.0. Thumbnails: `npm install sharp`; without it an image is
previewed as it is stored.

## What the application writes

```typescript
@Module({
    imports: [
        ResumableModule.forRoot({ fileProvider }),
    ],
    controllers: [
        UploadController,
    ],
})
export class AppModule {}

@Controller('upload')
@UseGuards(SessionGuard)
export class UploadController extends AbstractResumableController {}
```

| Element | Note |
|---|---|
| the `FileProvider` | with the temporary alias among its filesystems; given to `forRoot`, or injected into the factory of `forRootAsync` |
| the module | once, in the root module: it is global |
| the controller | a class that extends `AbstractResumableController`, with `@Controller(<path>)`; no constructor needed |
| the guards | `@UseGuards` on that class: the four routes |
| the move | `FileProvider.move('@bltmp/<name>', …)` when the form is posted |

## Client: `@blackcube/aurelia-bridge-resumablejs`

For `@Controller('upload')`:

| Option | Value |
|---|---|
| `endpoint` | `/upload` |
| `preview-endpoint` | `/upload/preview?name=__name__` — the bridge replaces `__name__` by `encodeURIComponent('@bltmp/<name>')` and appends `&original=1` on the link of a file |
| `delete-endpoint` | `/upload/delete?name=__name__` |

The requests of the preview are the browser's (`<img>`, link, `fetch` of an SVG): no header of the client. A guard of
the class that reads `Authorization` refuses them.

## Differences with the PHP

| `blackcube/resumable` | Here | Where |
|---|---|---|
| handlers the application routes; the upload handler answers any method, `GET` the test, the others the upload | four routes of a controller, `POST` alone uploads | this package |
| a refusal has no body | the body of the exception of NestJS | this package |
| `application/json; charset=UTF-8` | `application/json; charset=utf-8` | Express |
| an exception reaches the error handler of the application | 500 by the filters of the application | this package |
| 404 for a file without an icon in the folder of the application | the icon of `@blackcube/fileprovider` | `@blackcube/resumablejs` |

The rest is the PHP: the statuses, the JSON of the upload, the chunks left in the storage (`<name>.part0` for a chunk
number that is no number), what a deletion deletes (a file of a sub-folder included) and refuses.

## Build

| Script (`package.json:58-65`) | Does |
|---|---|
| `npm run build` | `rimraf ./dist`, `tsc --emitDeclarationOnly`, `rollup -c` (`@nestjs/*`, `@blackcube/*`, `node:*` external): `dist/index.cjs`, `dist/index.es.js`, `dist/types/` |
| `npm publish` | `prepublishOnly`: `npm run build` first |
| `npm test` | Jest in ES-module mode (`node --experimental-vm-modules`), the TypeScript compiled to CommonJS by `ts-jest` (`tsconfig.spec.json`) |

## Tests

`src/abstract-resumable.controller.spec.ts`: a NestJS application compiled with `@nestjs/testing`, listening on a
local port, on a `FileProvider` of two local folders of a temporary root, asked with `fetch`. No mock. 39 tests; on
2026-12-24: 39 passed.

| Reference | Cases |
|---|---|
| extending: path, guards, override, UTF-8 disposition, `forRootAsync` | 5 tests |
| the Cests of `blackcube/resumable` | 31 tests: `ResumableUploadCest` 8, `ResumableDeleteCest` 8, `ResumablePreviewCest` 10, `ResumableFlowCest` 5 |
| `tests/php-resumable.json` (59 entries: 47 answers, 11 states of the storage, 1 error) | 2 tests: the upload, the deletion; the 2 uploads by `PUT` and `DELETE` are not asked |
| `tests/php-resumable-preview.json` (97 answers of `ResumablePreviewHandler`, 22 stored files, 6 configurations; PHP 8.5, GD 2.3.3) | 1 test |

Compared: the status of every answer; under a success, the body and the content type of the upload (the charset
without its case), the content type, the disposition and the length of a preview, a content as it is stored and an icon
byte for byte (SHA-1), a thumbnail by its format and its size; the files left in the temporary storage after the
uploads, and whether a file is still there after its deletion. A measurement is never edited: where the answer is not the one of the PHP — the
table above — the test asserts the difference.
