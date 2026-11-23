# Utils

This project contains various utility scripts for different tasks.

## Scripts

- `detect_text_encoding`: Detects the encoding of text files and optionally
  converts them to GB18030 encoding.
- `remove_html_tag`: Removes HTML tags from files in a directory.
- `find_keyword_in_commit`: Searches for a keyword in Git commit messages.
- `export_pdf_bookmark`: Exports bookmarks from a PDF file.
- `gpu_burn`: Keeps the GPU at full compute load with a WebGPU compute shader.

## Usage

Node.js and pnpm are managed by [mise](https://mise.jdx.dev/). Install them and
the packages using the following commands:

```shell
mise install
pnpm install
```

To run any of the scripts, use the following command:

```shell
node scripts/<script> [options]
```
