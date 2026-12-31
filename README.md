# @blackcube/nestjs-resumablejs

The server side of Resumable.js for a NestJS application: the module that gives the application the
`ResumableService` of `@blackcube/resumablejs`, and an abstract controller with its routes — the test and the upload
of a chunk, the preview of a file, the deletion of a temporary file. The application extends the controller under its
path and behind its guards, and writes nothing else. The NestJS routes of `blackcube/resumable`.

Documentation: [docs/](docs/index.md) for developers, [llm-doc/](llm-doc/index.md) for LLMs — both shipped in the
package.

## Installation

```bash
npm install @blackcube/nestjs-resumablejs @blackcube/resumablejs @blackcube/fileprovider
```

On Express (`@nestjs/platform-express`): a chunk is a multipart part, read by Multer. The thumbnails are made by
`sharp`, an optional peer of `@blackcube/fileprovider`: `npm install sharp`.

## Usage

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
```

```typescript
@Controller('upload')
@UseGuards(SessionGuard)
export class UploadController extends AbstractResumableController {}
```

| Route | Answers | |
|---|---|---|
| `GET /upload` | the test of a chunk: 200 already there, 204 to send | [docs/routes.md](docs/routes.md) |
| `POST /upload` | a chunk received: `{ complete, finalFilename }` | [docs/routes.md](docs/routes.md) |
| `GET /upload/preview?name=…` | a thumbnail, the file with `original=1`, the icon of its type | [docs/routes.md](docs/routes.md) |
| `DELETE /upload/delete?name=…` | a temporary file deleted: 204; 403 outside the temporary storage | [docs/routes.md](docs/routes.md) |

The module, its options and the `FileProvider` of the application: [docs/installation.md](docs/installation.md).

## Related packages

| Package | |
|---|---|
| [`blackcube/resumable`](https://packagist.org/packages/blackcube/resumable) ([GitHub](https://github.com/blackcubeio/resumable)) | the PHP original, its handlers for a Yii3 application |
| [`@blackcube/resumablejs`](https://www.npmjs.com/package/@blackcube/resumablejs) ([GitHub](https://github.com/blackcubeio/nodejs-resumablejs)) | the service the routes call, without a framework |
| [`@blackcube/fileprovider`](https://www.npmjs.com/package/@blackcube/fileprovider) ([GitHub](https://github.com/blackcubeio/nodejs-fileprovider)) | the filesystems under aliases, the thumbnails, the file type icons |
| [`@blackcube/aurelia-bridge-resumablejs`](https://www.npmjs.com/package/@blackcube/aurelia-bridge-resumablejs) ([GitHub](https://github.com/blackcubeio/aurelia-bridge-resumablejs)) | the client, Aurelia 2 |
| [`axum-resumablejs`](https://crates.io/crates/axum-resumablejs) ([GitHub](https://github.com/blackcubeio/axum-resumablejs)) | the same routes for an axum application, in Rust |
| [`blackcube-resumablejs`](https://crates.io/crates/blackcube-resumablejs) ([GitHub](https://github.com/blackcubeio/rust-resumable)) | the service behind those axum routes |

## Tests

`npm test`: a real NestJS application on Express, asked over HTTP, on a real `FileProvider`, no mock — the Cests of
`blackcube/resumable` and what its handlers were measured to answer. See
[docs/installation.md](docs/installation.md).

## License

BSD-3-Clause, see [LICENSE.md](LICENSE.md).
