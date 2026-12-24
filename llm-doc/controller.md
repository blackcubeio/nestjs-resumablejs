# nestjs-resumablejs — `AbstractResumableController`

File: `src/abstract-resumable.controller.ts`. `@Injectable()`, abstract, no `@Controller` (`:65-66`); constructor
`(protected readonly resumableService: ResumableService)` (`:67-70`). `<path>` is the path of the class that extends
it.

## Routes

| Route | Method | Decorators | Ref |
|---|---|---|---|
| `GET <path>` | `testChunk(query, response)` | `@Get()`, `@Query()`, `@Res({ passthrough: true })` | `:72-81` |
| `POST <path>` | `uploadChunk(body, file)` | `@Post()`, `@HttpCode(200)`, `@UseInterceptors(FileInterceptor('file'))`, `@Body()`, `@UploadedFile()` | `:83-94` |
| `GET <path>/preview` | `preview(name, original)` | `@Get('preview')`, `@Query('name')`, `@Query('original')` | `:96-113` |
| `DELETE <path>/delete` | `deleteTmpFile(name)` | `@Delete('delete')`, `@HttpCode(204)`, `@Query('name')` | `:115-134` |

The names of the routes, of the fields and of the part are enums (`src/resumable.enums.ts:9-30`): `ResumableRoute`
(`preview`, `delete`), `ResumableParameter` (the four `resumable*` fields), `ResumableField` (`file`),
`ResumableOriginal` (`1`).

## What each route reads

| Route | Reads | Refuses (400) | Ref |
|---|---|---|---|
| test | the query, as an object | `resumableIdentifier`, `resumableFilename` or `resumableChunkNumber` not a string | `src/abstract-resumable.controller.ts:30-34`, `:74-78` |
| upload | the body Multer parsed, the file `file` in memory | one of the four `resumable*` fields not a string, or no file | `:37-42`, `:87-91` |
| preview | `name`, `original` of the query | `name` not a string, or empty | `:98-100` |
| delete | `name` of the query | `name` not a string, or empty | `:118-120` |

`readChunk(fields, required)` (`:141-158`) builds the `IResumableChunk` of the service: `null` when a required field is
not a string — missing, or sent as a list —, an empty string for a field that is not required and not there
(`resumableTotalChunks` at the test). An empty string is a string: `resumableIdentifier=` is not refused.

The parameters are typed `unknown` and checked by the routes themselves, without a validation class; the five other
fields Resumable.js sends (`resumableChunkSize`, `resumableCurrentChunkSize`, `resumableTotalSize`, `resumableType`,
`resumableRelativePath`) are not read.

## What each route answers

| Route | Case | Answer | Ref |
|---|---|---|---|
| test | the chunk is there | 200, no body | `:80` |
| test | the chunk is not there | 204 | `:80` |
| upload | chunk saved, file incomplete | 200, `{"complete":false,"finalFilename":null}` | `:93` |
| upload | last chunk | 200, `{"complete":true,"finalFilename":"<clean name>"}` | `:93` |
| preview | an SVG | 200, the file, `Content-Type: image/svg+xml`, `Content-Disposition: inline; filename="<name>"` | `:108-112` |
| preview | an image | 200, the thumbnail — the file with `original=1` —, the type of the stored file, the same disposition | `:102`, `:108-112` |
| preview | any other file that exists | 200, the icon, `image/png`, `inline; filename="icon.png"`, `Content-Length` | `:108-112` |
| preview | no file | 404, `NotFoundException` | `:104-106` |
| delete | a file of the temporary storage, a sub-folder included, there or not | 204 | `:116`, `:123` |
| delete | a refusal, as `isRefusal` of `@blackcube/resumablejs` tells it: a name that does not start with `@bltmp/` (another alias, no alias, `@bltmp` alone), a path that climbs out of the storage (`@bltmp/../outside.txt`) | 403, `ForbiddenException(error.message)` | `:127-130` |
| any | another error of the service or of the `FileProvider` | rethrown: 500 by default | `:132`, and nothing caught in the three other routes |

The JSON of the upload is the `IResumableChunkResult` the service returns, serialized by NestJS
(`application/json; charset=utf-8`). The headers of a preview are the ones of the `StreamableFile`; the disposition
goes through `writeHeader` (`:162-164`), the UTF-8 bytes of the name read as Latin-1, so that Node writes them as they
are.

What a preview is — which files are images, the size of a thumbnail, the folder of the icons — is decided by
`handlePreview` of `@blackcube/resumablejs`; what `deleteTmpFile` refuses, by its `deleteTmpFile`.

## Measured

`src/abstract-resumable.controller.spec.ts`, on a real application over HTTP:

| Matter | Ref |
|---|---|
| the four routes under the path of the class that extends | `:443-462` |
| its guards on the four routes | `:464-482` |
| a route overridden with its own decorators; the inherited path is no route any more, the other routes stay | `:484-495` |
| the disposition of `été.jpg` in UTF-8 bytes | `:497-505` |
| the Cests of `blackcube/resumable`: upload 8, delete 8, preview 10, flow 5 | `:548-876` |
| `tests/php-resumable.json`: the upload, the answers and the chunks left behind | `:889-1002` |
| `tests/php-resumable.json`: the deletion | `:1004-1037` |
| `tests/php-resumable-preview.json`: 97 answers of the preview | `:1051-1138` |
