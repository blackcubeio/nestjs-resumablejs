# nestjs-resumablejs — Module

`ResumableModule` (`src/resumable.module.ts:20-51`), `@Module({})` with two static methods.

| Method | Lines | Answers |
|---|---|---|
| `forRoot(options: IResumableModuleOptions): DynamicModule` | `src/resumable.module.ts:22-28` | `forRootAsync()` with a factory that answers `options` |
| `forRootAsync(options: IResumableModuleAsyncOptions): DynamicModule` | `src/resumable.module.ts:30-50` | the dynamic module below |

The dynamic module (`src/resumable.module.ts:31-49`):

- `global: true` (line 33): imported once, in the root module; every module of the application can inject `ResumableService`.
- `imports: options.imports` (line 34).
- one provider (lines 36-44): token `ResumableService` (the class of `@blackcube/resumablejs`), `useFactory` = the options awaited, `fileProvider` taken out of them, `new ResumableService(fileProvider, <the other options>)`; `inject: options.inject`. One instance for the whole application.
- `exports: [ResumableService]` (lines 46-48).

## Options

`IResumableModuleOptions` (`src/resumable.interfaces.ts:13-15`) extends the `IResumableOptions` of `@blackcube/resumablejs`:

| Option | Default | Role |
|---|---|---|
| `fileProvider` | required | the `FileProvider` of `@blackcube/fileprovider` the service works on; its temporary alias (`@bltmp`) is where the chunks and the assembled files go |
| `thumbnailWidth` | 200 | the width of a thumbnail |
| `thumbnailHeight` | 200 | its height |
| `filetypeIconAlias` | the icons of `@blackcube/fileprovider` | a folder of the disk with its last `/`: `<extension>.png`, `file.png` |

`IResumableModuleAsyncOptions` (`src/resumable.interfaces.ts:18-22`): `imports?`, `inject?`, `useFactory` answering `IResumableModuleOptions` or a promise of it.

```typescript
ResumableModule.forRoot({ fileProvider })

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
})
```

An application that extends `ResumableService` does not import `ResumableModule`: see `extension.md`.

## Tests

`forRoot`: every test application of `src/abstract-resumable.controller.spec.ts` (`TestApp.startOn`, `:194-196`). `forRootAsync`: `:507-545` — the `FileProvider` injected from a provider of a module of the application, thumbnails of 320 × 240 as the PHP was measured to make them.
