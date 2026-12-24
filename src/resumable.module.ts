/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import { ResumableService } from '@blackcube/resumablejs';
import { type DynamicModule, Module } from '@nestjs/common';
import type { IResumableModuleAsyncOptions, IResumableModuleOptions } from './resumable.interfaces';

/**
 * THE RESUMABLE UPLOAD of the application: ONE `ResumableService` of `@blackcube/resumablejs`, built at start-up on the
 * `FileProvider` of the application and global, imported once (the root module) and injected where files are
 * received — in the controller that extends `AbstractResumableController` first. `forRoot` when the `FileProvider` is
 * at hand, `forRootAsync` when it is a provider of the application.
 *
 * An application that extends `ResumableService` does not import this module: it provides its own class under the
 * `ResumableService` token.
 */
@Module({})
export class ResumableModule {
    static forRoot(options: IResumableModuleOptions): DynamicModule {
        return ResumableModule.forRootAsync({
            useFactory: (): IResumableModuleOptions => {
                return options;
            },
        });
    }

    static forRootAsync(options: IResumableModuleAsyncOptions): DynamicModule {
        return {
            module: ResumableModule,
            global: true,
            imports: options.imports,
            providers: [
                {
                    provide: ResumableService,
                    useFactory: async (...args: unknown[]): Promise<ResumableService> => {
                        const { fileProvider, ...resumableOptions } = await options.useFactory(...args);

                        return new ResumableService(fileProvider, resumableOptions);
                    },
                    inject: options.inject,
                },
            ],
            exports: [
                ResumableService,
            ],
        };
    }
}
