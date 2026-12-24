# Routes

The four routes of `AbstractResumableController`, under the path of the controller that extends it — `/upload` in the
examples. Each one calls the `ResumableService` of `@blackcube/resumablejs`.

| Route | Method of the controller | Service |
|---|---|---|
| `GET /upload` | `testChunk` | `handleTestChunk` |
| `POST /upload` | `uploadChunk` | `handleUploadChunk` |
| `GET /upload/preview` | `preview` | `handlePreview` |
| `DELETE /upload/delete` | `deleteTmpFile` | `deleteTmpFile` |

## Test a chunk — `GET /upload`

Resumable.js asks whether a chunk is already there before sending it.

| | |
|---|---|
| Receives | the query: `resumableIdentifier`, `resumableFilename`, `resumableChunkNumber` — the other `resumable*` fields are ignored |
| Answers | `200` when the chunk is there — Resumable.js skips it —, `204` when it is not — Resumable.js sends it; no body |
| Refuses | `400` when one of the three fields is missing, or sent as a list (`resumableIdentifier[]=…`) |

An empty identifier or an empty filename is not refused: no chunk answers to it, `204`.

## Upload a chunk — `POST /upload`

| | |
|---|---|
| Receives | a multipart body: `resumableIdentifier`, `resumableFilename`, `resumableChunkNumber`, `resumableTotalChunks`, and the chunk as the file `file` |
| Answers | `200` and the JSON `{ "complete": false, "finalFilename": null }`; with the last chunk, `{ "complete": true, "finalFilename": "<clean name>" }` — the file is assembled in `@bltmp/<clean name>`, its chunks deleted |
| Refuses | `400` when one of the four fields or the chunk is missing, and when the body is not a multipart one |

- The name is cleaned: `../../../etc/passwd` is stored as `etc_passwd`, `my photo (1).jpg` as `my_photo_1_.jpg`.
- A chunk received twice keeps its first copy.
- The chunk is read in memory by Multer before it is saved.

## Preview a file — `GET /upload/preview?name=…`

| | |
|---|---|
| Receives | the query: `name`, the full name of a stored file — `@bltmp/<name>`, or any other alias of the `FileProvider` —, and `original` |
| Answers | `200` and the content, `Content-Type`, `Content-Disposition: inline; filename="<name>"` |
| Refuses | `400` without `name`; `404` when the file does not exist |

| File | Content | `Content-Type` |
|---|---|---|
| `svg` | the file as it is | `image/svg+xml` |
| `png`, `jpg`, `jpeg`, `gif`, `webp`, `avif` | a thumbnail of the size of the options; the image as it is stored with `original=1` | the type of the stored file |
| any other file that exists | the icon of its extension, named `icon.png`, with its `Content-Length` | `image/png` |

- The name of the file is written in the header as the PHP writes it, in UTF-8 and without encoding:
  `filename="été.jpg"`.
- An image whose content is not one (a text named `fake.png`) cannot be resized: `500`, by the filters of the
  application; with `original=1` it is answered as it is stored.

## Delete a temporary file — `DELETE /upload/delete?name=…`

| | |
|---|---|
| Receives | the query: `name`, the full name of the file, `@bltmp/<name>` |
| Answers | `204`, the file being there or not |
| Refuses | `400` without `name`; `403` for a file that is not one of the temporary storage — another alias (`@blfs/…`), no alias, a path that climbs (`@bltmp/../…`), a sub-folder |

## Guards

`@UseGuards(…)` on the controller that extends applies to the four routes: a request a guard refuses reaches none of
them.

The preview is asked by the browser itself — the source of an `<img>`, a link —, without the headers a client sets on
its own requests: a guard of the class that reads `Authorization` refuses it. Such an application guards the preview
by what the browser sends (a cookie), or makes its guard let that route through.

## Overriding a route

A method the controller of the application overrides carries its own decorators — its route, its parameters — and
replaces the inherited one; the routes it does not override stay:

```typescript
@Controller('upload')
export class UploadController extends AbstractResumableController {
    /** The preview at `GET /upload/thumbnail?file=…`; `GET /upload/preview` is no route any more. */
    @Get('thumbnail')
    override preview(@Query('file') name: unknown, @Query('original') original: unknown): Promise<StreamableFile> {
        return super.preview(name, original);
    }
}
```

## Errors

| Case | Exception | Status |
|---|---|---|
| a field, the chunk or `name` missing | `BadRequestException` | 400 |
| the file to preview does not exist | `NotFoundException` | 404 |
| the file to delete is not a temporary file | `ForbiddenException`, with the message of the `ResumableError` of the service | 403 |
| anything else the service or the `FileProvider` throws | left to the filters of the application | 500 by default |

## Differences with the PHP

Measured against the handlers of `blackcube/resumable` (see [installation.md](installation.md), Tests).

| `blackcube/resumable` | Here |
|---|---|
| any method that is not `GET` uploads a chunk | `POST` alone is routed |
| a refusal has no body | the body of the exception of NestJS, or what the filters of the application make of it |
| `Content-Type: application/json; charset=UTF-8` | `application/json; charset=utf-8`, by Express |
| an exception goes to the error handler of the application (a text named as an image, a name cleaned to nothing) | `500`, by the filters of the application |
| `404` for a file without an icon in the folder of the icons of the application | the icon of `@blackcube/fileprovider` |
| a chunk number that is no number is chunk 0 (`<name>.part0`) | the same answers, the chunk is stored as `<name>.partNaN` — `@blackcube/resumablejs` |
| a file in a sub-folder of the temporary storage is deleted, `204` | refused, `403` — `@blackcube/resumablejs` |
| the alias alone (`name=@bltmp`) is refused, `403` | `204`, nothing to delete — `@blackcube/resumablejs` |
