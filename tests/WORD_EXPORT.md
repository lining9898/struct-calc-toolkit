# Word 和浏览器验证

安装 Python 3、playwright、python-docx、lxml 与 Chromium。默认浏览器为 /usr/bin/chromium，可用 CHROMIUM 指定可执行文件。运行下列命令。

```sh
npm test
target=$(mktemp -d)
npm run build -- "$target"
BUILD_DIR="$target" python tests/verify_matrix.py
python tests/verify_current_standards.py
python tests/verify_word_export.py
```

矩阵脚本可用 PRINT_DIR 指向已有目录保存打印样本。Word 样本默认保存在 /tmp/struct-calc-word-samples，可用 WORD_SAMPLES_DIR 指定。规范测试会刷新 audit/tool-inventory.json，提交前应检查差异。

共享导出器以 ALC 样本为排版依据，正文版心宽 8312 twip。测试检查原生 OOXML、目录书签与页码域、分节、表格及嵌套表格宽度、中文字体和上下标。用目标排版软件打开后更新域并检查分页。规范核查范围见 audit/review.md。
