# Documentation — @blackcube/nestjs-resumablejs

The server side of Resumable.js for a NestJS application on Express — the routes of `blackcube/resumable` (PHP): the
chunks tested, received and assembled in the temporary storage of `@blackcube/fileprovider`, a stored file previewed,
the temporary file deleted on demand. The work is the `ResumableService` of `@blackcube/resumablejs`; this package
gives it to the application and routes it.

## What this package gives you

```
  Resumable.js (@blackcube/aurelia-bridge-resumablejs)
     GET  /upload?resumableChunkNumber=3&…          is chunk 3 there?
     POST /upload  multipart: resumable* + file     chunk 3
     GET  /upload/preview?name=%40bltmp%2Fcv.pdf    the preview of the file
     DELETE /upload/delete?name=%40bltmp%2Fcv.pdf   the temporary file
            │
            ▼  UploadController extends AbstractResumableController
               @Controller('upload'), the guards of the application
            │
            ▼  ResumableService (@blackcube/resumablejs), provided by ResumableModule
            │
            ▼  FileProvider (@blackcube/fileprovider), the system of @bltmp: local or S3
```

Two parts:

- **The module** — `ResumableModule`: one `ResumableService` for the application, built on its `FileProvider`.
- **The controller** — `AbstractResumableController`: the four routes, under the path and behind the guards of the
  class that extends it.

## Contents

| File | Topic |
|---|---|
| [installation.md](installation.md) | Install, import the module, extend the controller, wire the client, the tests |
| [routes.md](routes.md) | Each route: what it receives, what it answers; overriding one; the differences with the PHP |

The service itself — its steps, its options, what a preview is — is documented in `@blackcube/resumablejs`.

## When to use what

| You want to… | Use |
|---|---|
| Receive files from Resumable.js in a NestJS application | `ResumableModule.forRoot({ fileProvider })` and a controller that extends `AbstractResumableController` |
| Take the `FileProvider` from a provider of the application | `ResumableModule.forRootAsync({ inject, useFactory })` |
| Change the size of the thumbnails, give your own file type icons | the options of the module: `thumbnailWidth`, `thumbnailHeight`, `filetypeIconAlias` |
| Protect the routes | `@UseGuards(…)` on the controller that extends |
| Route one of the routes another way | override its method in the controller that extends, with its own decorators |
| Keep the file once the form is posted | `FileProvider.move('@bltmp/<name>', '@blfs/…')`, in the application |
| Write the routes yourself, or use another server than Express | `@blackcube/resumablejs` alone: its `ResumableService` has no framework |

## Conventions

- **The path and the guards are the application's.** The package declares no `@Controller`: the routes exist where a
  class of the application extends the abstract controller.
- **A refusal is an exception of NestJS.** `BadRequestException`, `NotFoundException`, `ForbiddenException`: the
  filters of the application shape their body.
- **The temporary storage only, to write.** The chunks, the assembled file and the deletions stay in `@bltmp`; the
  application moves what it keeps. A preview reads a file under any alias of the `FileProvider`.
- **The PHP is the reference.** The statuses, the JSON of an upload, the headers of a preview: as the handlers of
  `blackcube/resumable` were measured to answer; what differs is listed in [routes.md](routes.md).
