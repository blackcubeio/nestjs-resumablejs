/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

import type { FileProvider } from '@blackcube/fileprovider';
import type { IResumableOptions } from '@blackcube/resumablejs';
import type { FactoryProvider, ModuleMetadata } from '@nestjs/common';

/** What the application tells the module: its `FileProvider`, and the options of the previews — the size of a
 * thumbnail, the folder of its file type icons —, which all have a default. */
export interface IResumableModuleOptions extends IResumableOptions {
    fileProvider: FileProvider;
}

/** The options built at start-up, from the providers of the application (its `FileProvider`, its configuration). */
export interface IResumableModuleAsyncOptions {
    imports?: ModuleMetadata['imports'];
    inject?: FactoryProvider['inject'];
    useFactory: FactoryProvider<IResumableModuleOptions | Promise<IResumableModuleOptions>>['useFactory'];
}

/** What Multer gives of a chunk received in memory: its bytes. */
export interface IResumableUploadedFile {
    buffer: Buffer;
}

/** What the test of a chunk needs of the response: its status. */
export interface IResumableResponse {
    status(code: number): unknown;
}
