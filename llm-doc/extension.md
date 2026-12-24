# nestjs-resumablejs — Extension

## Extension points

| Where | Member | Use |
|---|---|---|
| the path | `@Controller(<path>)` on the class that extends `AbstractResumableController` | where the four routes are |
| the guards | `@UseGuards(…)` on that class | the four routes behind them (`src/abstract-resumable.controller.spec.ts:464-482`) |
| a route | a method overridden with its own decorators, calling `super` | another route name, other parameters; the inherited route is gone, the others stay (`:484-495`) |
| the service | `protected readonly resumableService` (`src/abstract-resumable.controller.ts:68`) | a route the application adds to its controller |
| the options | `thumbnailWidth`, `thumbnailHeight`, `filetypeIconAlias` of the module (`src/resumable.interfaces.ts:13-15`) | the size of the thumbnails, the icons of the application |
| the storage | the options of the `FileProvider` | `@bltmp` local or S3, another temporary alias |
| the refusals | the exception filters of the application | the body of a 400, a 403, a 404 |
| the service class | a provider of the application under the `ResumableService` token, instead of `ResumableModule` | a class that extends `ResumableService` |

A route overridden:

```typescript
@Controller('upload')
export class UploadController extends AbstractResumableController {
    @Get('thumbnail')
    override preview(@Query('file') name: unknown, @Query('original') original: unknown): Promise<StreamableFile> {
        return super.preview(name, original);
    }
}
```

## Not extensible

| Element | Reason |
|---|---|
| the names of the inherited routes | `preview`, `delete` under the path (`src/resumable.enums.ts:9-12`); another name is an override |
| the name of the part that carries the chunk | `file` (`:23-25`), set when the class is declared (`src/abstract-resumable.controller.ts:85`) |
| the fields read | the four `resumable*` of `ResumableParameter` (`src/resumable.enums.ts:15-20`) |
| the statuses | 200 or 204 for the test, 200 for the upload, 204 for the deletion (`src/abstract-resumable.controller.ts:80`, `:84`, `:116`) |
| the server | Express: `FileInterceptor` of `@nestjs/platform-express` (`:25`, `:85`) |
| what a preview is, what a deletion refuses | `ResumableService` of `@blackcube/resumablejs` |
