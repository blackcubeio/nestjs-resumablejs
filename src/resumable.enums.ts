/**
 * @copyright 2010-2026 Blackcube - Philippe Gaultier
 * @license https://www.blackcube.io/license
 * @link https://www.blackcube.io
 */

/** The routes of the controller, under the path the application gives it: the test and the upload of a chunk are at
 * the path itself. */
export enum ResumableRoute {
    PREVIEW = 'preview',
    DELETE = 'delete',
}

/** The fields of Resumable.js the routes read — in the query of the test, in the multipart body of the upload. */
export enum ResumableParameter {
    IDENTIFIER = 'resumableIdentifier',
    FILENAME = 'resumableFilename',
    CHUNK_NUMBER = 'resumableChunkNumber',
    TOTAL_CHUNKS = 'resumableTotalChunks',
}

/** The part of the multipart body that carries the chunk. */
export enum ResumableField {
    FILE = 'file',
}

/** The value of `original` that asks an image as it is stored instead of its thumbnail. */
export enum ResumableOriginal {
    ASKED = '1',
}
