# Changelog

All notable changes to this project will be documented in this file.

## [Unreleased]

Initial release.

- `ResumableModule`: one global `ResumableService` of `@blackcube/resumablejs` for the application, built on its
  `FileProvider`; `forRoot` or `forRootAsync`; options `thumbnailWidth`, `thumbnailHeight`, `filetypeIconAlias`.
- `AbstractResumableController`: the routes of `blackcube/resumable` for a NestJS application on Express, that the
  application extends under its path and behind its guards — `GET` the test of a chunk (200, 204), `POST` a chunk
  (`{ complete, finalFilename }`), `GET preview?name=…` a thumbnail, the file with `original=1` or the icon of its
  type, `DELETE delete?name=…` a temporary file (204; 403 outside the temporary storage).
- A refusal is an exception of NestJS (400, 403, 404); a route is overridden by its method, with its own decorators.
- Documentation: `docs/` for developers, `llm-doc/` for LLMs, shipped in the package.
- Tested on a real NestJS application over HTTP, no mock: the Cests of `blackcube/resumable` (upload 8, delete 8,
  preview 10, flow 5) and what its handlers were measured to answer — 59 entries for the upload and the deletion, 97
  answers for the preview.
