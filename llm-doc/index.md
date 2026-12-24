# @blackcube/nestjs-resumablejs — LLM index

**Role:** the routes of `blackcube/resumable` (PHP) for a NestJS application on Express. `ResumableModule` gives the application one `ResumableService` of `@blackcube/resumablejs`, built on its `FileProvider`; `AbstractResumableController` carries the four routes — test a chunk, upload a chunk, preview a file, delete a temporary file — and the application extends it under its path and its guards. No `@Controller` in the package. The client is `@blackcube/aurelia-bridge-resumablejs`; the same routes for axum are `axum-resumablejs`.

## Package card

| | |
|---|---|
| Package | `@blackcube/nestjs-resumablejs` (`package.json:2`) |
| Entry point | the package root only (`src/index.ts:7-15`): `AbstractResumableController`, `ResumableModule`, enums `ResumableField`, `ResumableOriginal`, `ResumableParameter`, `ResumableRoute`, types `IResumableModuleAsyncOptions`, `IResumableModuleOptions`, `IResumableResponse`, `IResumableUploadedFile` |
| Classes | `ResumableModule` (`src/resumable.module.ts:20-51`), `AbstractResumableController` (`src/abstract-resumable.controller.ts:65-135`) |
| Routes | of the controller: `GET <path>` (`:72-81`), `POST <path>` (`:83-94`), `GET <path>/preview` (`:96-113`), `DELETE <path>/delete` (`:115-134`) |
| Builds | ES module `dist/index.es.js`, CommonJS `dist/index.cjs`, declarations `dist/types/` (`package.json`, `rollup.config.js`) |
| Requires | peers `@nestjs/common` ^12.1.3, `@nestjs/platform-express` ^12.1.3, `@blackcube/resumablejs` ^1.1, `@blackcube/fileprovider` ^1.0 (`package.json:52-57`); `sharp` (optional peer of `@blackcube/fileprovider`) for the thumbnails |
| Service | `ResumableService` of `@blackcube/resumablejs` — not re-exported: imported from that package |
| PHP counterpart | `blackcube/resumable` (`ResumableUploadHandler`, `ResumablePreviewHandler`, `ResumableDeleteHandler`) |
| Client | `@blackcube/aurelia-bridge-resumablejs` (`blak-upload`) |
| License | BSD-3-Clause |

## Rules

- The package declares no route by itself: `AbstractResumableController` is abstract and carries no `@Controller`. The routes exist under the path of the class that extends it (`@Controller('upload')`), behind its guards (`@UseGuards`).
- The controller is `@Injectable()` and takes `ResumableService` in its constructor, `protected` (`src/abstract-resumable.controller.ts:65-70`): a class that extends it without a constructor is injected the same.
- `ResumableModule` is global and provides `ResumableService` under its class (`src/resumable.module.ts:33-48`): imported once, in the root module.
- `GET <path>`: 400 unless `resumableIdentifier`, `resumableFilename` and `resumableChunkNumber` are strings of the query (`src/abstract-resumable.controller.ts:30-34`, `:74-78`, `:148-150`) — a field sent as a list is none; an empty string is one. Then `handleTestChunk`: `true` → 200, `false` → 204, by `response.status()` on the passthrough response (`:80`).
- `POST <path>`: `@HttpCode(200)`, `FileInterceptor('file')` (`:84-85`); 400 unless the four fields (`:37-42`) are strings of the body and the file `file` is there (`:87-91`) — a JSON body has no file: 400. Then `handleUploadChunk(chunk, file.buffer)`, its result as the JSON of the answer (`:93`).
- `GET <path>/preview`: 400 unless `name` is a non-empty string (`:98-100`); `handlePreview(name, original === '1')` (`:102`, `src/resumable.enums.ts:28-30`); `null` → 404 (`src/abstract-resumable.controller.ts:104-106`); else a `StreamableFile` with `type`, `disposition: inline; filename="<filename>"` and `length` when the service tells it — an icon (`:108-112`).
- The disposition is written as its UTF-8 bytes (`writeHeader`, `:162-164`): `filename="été.jpg"` travels as the PHP sends it.
- `DELETE <path>/delete`: `@HttpCode(204)` (`:116`); 400 unless `name` is a non-empty string (`:118-120`); `deleteTmpFile(name)`; a refusal — `isRefusal(error)` of `@blackcube/resumablejs`: a name outside `@bltmp/`, a path that climbs out of it — becomes `ForbiddenException(error.message)`, 403, as the handler of the PHP catches both; any other error is rethrown as it is (`:122-133`).
- A refusal is an exception of NestJS without a message (`BadRequestException()`, `NotFoundException()`): its body is the one of NestJS, or of the filters of the application.
- An error of the service or of the `FileProvider` (the thumbnail of a text named as an image, a name cleaned to nothing) is not caught: 500 by default.
- A method overridden in the class that extends replaces the route: it carries its own decorators and calls `super`.

## Parts

| File | Content | Read when |
|---|---|---|
| `module.md` | `ResumableModule`: `forRoot`, `forRootAsync`, the options, the provider it declares. | before importing the module |
| `controller.md` | `AbstractResumableController`: each route, what it reads, what it answers, the exceptions. | before extending the controller or wiring a client |
| `integration.md` | Installation, module, controller, client, differences with the PHP, tests and their references. | before plugging the package in or running its tests |
| `extension.md` | What extends (the path, the guards, a route overridden, the service), what does not. | before changing or extending the package |

A bare reference (`:n`) points into the file named last before it.
