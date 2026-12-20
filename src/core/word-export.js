/* Native OOXML export. All existing calculation templates use this shared renderer. */
(function () {
    'use strict';
    var FONT = { ascii: 'Times New Roman', hAnsi: 'Times New Roman', eastAsia: '宋体', cs: 'Times New Roman' };
    var HEAD_FONT = { ascii: 'Arial', hAnsi: 'Arial', eastAsia: '黑体', cs: 'Arial' };
    var WIDTH = 11906 - 2*1797; // A4，左右边距按样本各 1797 twip。
    function build(html, title) {
        var D = window.docx;
        if (!D) throw new Error('Word 导出组件未加载，请刷新页面后重试。');
        var dom = new DOMParser().parseFromString(html, 'text/html');
        // 模板只控制版式。日期取本次导出时间，工程信息留给编制人填写。
        var cover = dom.querySelector('.cover');
        var name = (dom.querySelector('.cover h1, h1')?.textContent || title || dom.title || '结构计算书')
            .trim().replace(/\.docx?$/i, '').replace(/计算计算书$/, '计算书')
            .replace('蒸压加气混凝土外墙板计算书', '蒸压加气混凝土（ALC）外墙板计算书');
        if (cover) {
            var separator = cover.nextElementSibling;
            if (separator && !separator.textContent.trim()) separator.remove();
            cover.remove();
        }
        dom.querySelectorAll('body > h1, table.sign, body > .meta').forEach(function(el) { el.remove(); });
        // 将有标题的步骤转成二级标题，保留公式、单位与行内上下标。
        dom.querySelectorAll('.step > b:first-child').forEach(function(b) {
            if (b.closest('table') || b.previousSibling || !b.textContent.trim()) return;
            if (!/^[①-⑳]/.test(b.textContent) && !b.parentNode.querySelector('div')) return;
            var h = dom.createElement('h3');
            h.append(...b.childNodes);
            b.replaceWith(h);
        });
        var chapters = [], major = 0, minor = 0, equation = 0, tableIndex = 0, caption = '';
        var center = D.AlignmentType.CENTER;
        function frontLine(text, before, style) {
            return new D.Paragraph({ style:style || 'Normal', alignment:center,
                spacing:{before:before,after:style ? 300 : 120,line:360},
                children:[new D.TextRun({text:text})] });
        }
        function frontMatter() {
            var now = new Date();
            var pages = [
                frontLine(name, 3600, 'Title'),
                frontLine('工程名称：【待补：工程名称】', 0),
                frontLine('编制单位：【待补：编制单位】', 0),
                frontLine(now.getFullYear() + ' 年 ' + (now.getMonth()+1) + ' 月', 0),
                new D.Paragraph({spacing:{before:1200},tabStops:[3402,6803].map(function(position) {
                    return {type:D.TabStopType.LEFT, position:position};
                }), children:[new D.TextRun('计算：'),new D.TextRun({children:[new D.Tab(),'校对：',new D.Tab(),'审核：']})]}),
                new D.Paragraph({pageBreakBefore:true,alignment:center,keepNext:true,spacing:{after:240},
                    children:[new D.TextRun({text:'目录',font:HEAD_FONT,size:32})]})
            ];
            chapters.forEach(function(c) {
                pages.push(new D.Paragraph({ indent:{left:c.level===1 ? 0 : 420}, spacing:{line:320,after:40},
                    tabStops:[{type:D.TabStopType.RIGHT,position:WIDTH,leader:D.LeaderType.DOT}],
                    children:[new D.InternalHyperlink({anchor:c.id,children:[
                        new D.TextRun({text:c.text,size:22,font:FONT,bold:c.level===1,color:'000000'})]}),
                        new D.TextRun({children:[new D.Tab()]}),new D.SimpleField('PAGEREF ' + c.id + ' \\h')]
                }));
            });
            return pages;
        }
        var blockTags = /^(DIV|P|H[1-6]|TABLE|UL|OL|LI|SECTION|ARTICLE|DETAILS|SUMMARY|BLOCKQUOTE|PRE)$/;
        function isBlock(n) { return n.nodeType === 1 && blockTags.test(n.tagName); }
        function runs(node, inherited) {
            var result = [], options = Object.assign({}, inherited || {});
            if (node.nodeType === 3) {
                var text = node.nodeValue.replace(/[\r\n\t]+/g, ' ').replace(/ {2,}/g, ' ');
                if (text) result.push(new D.TextRun(Object.assign({}, options, { text: text })));
                return result;
            }
            if (node.nodeType !== 1 || /^(SCRIPT|STYLE|BUTTON|SVG|CANVAS|INPUT|SELECT)$/.test(node.tagName)) return result;
            if (node.tagName === 'BR') return [new D.TextRun({ break: 1 })];
            if (/^(B|STRONG|TH)$/.test(node.tagName)) options.bold = true;
            if (/^(I|EM)$/.test(node.tagName)) options.italics = true;
            if (node.tagName === 'SUB') options.subScript = true;
            if (node.tagName === 'SUP') options.superScript = true;
            var href = node.getAttribute('href');
            if (node.tagName === 'A' && /^https?:\/\//i.test(href || '')) {
                return [new D.ExternalHyperlink({ link: href, children: Array.from(node.childNodes).flatMap(function(n) { return runs(n, Object.assign({}, options, { color: '245A81', underline: {} })); }) })];
            }
            Array.from(node.childNodes).forEach(function(n) { result = result.concat(runs(n, options)); });
            return result;
        }
        // 两侧等宽，长公式在中栏换行，编号始终在同一行的右栏。
        function equationRow(children, number) {
            var widths = [940, WIDTH - 1880, 940];
            var none = {style:D.BorderStyle.NONE,size:0,color:'000000'};
            return new D.Table({
                width:{size:WIDTH,type:D.WidthType.DXA},columnWidths:widths,layout:D.TableLayoutType.FIXED,
                borders:{top:none,bottom:none,left:none,right:none,insideHorizontal:none,insideVertical:none},
                rows:[new D.TableRow({cantSplit:true,children:widths.map(function(width,index) {
                    return new D.TableCell({
                        width:{size:width,type:D.WidthType.DXA},verticalAlign:D.VerticalAlign.CENTER,
                        margins:{left:0,right:0,top:40,bottom:40},
                        children:[new D.Paragraph({style:'FormulaText',keepLines:true,
                            alignment:index===2 ? D.AlignmentType.RIGHT : center,spacing:{line:300,after:0},
                            children:index===1 ? children : [new D.TextRun({text:index===2 ? number : '',size:20})]})]
                    });
                })})]
            });
        }
        var nextPage = false;
        function paragraph(nodes, parent, cellFormat) {
            var tag = parent.tagName || '';

            var title = tag === 'H1';
            var heading = /^H[1-6]$/.test(tag) || parent.matches('.step-title, .calc-step-title');
            var small = !!parent.closest('.ref-box, .note, .small');
            var subtitle = parent.matches('.sub, .subtitle, .calc-name');
            var formula = !!parent.closest('.formula-box');
            var style = title ? 'Title' : tag === 'H2' ? 'Heading1' : heading ? 'Heading2' :
                cellFormat ? 'TableText' : formula ? 'FormulaText' : small ? 'ReferenceText' : 'Normal';
            var sectionLabel = !cellFormat && /[：:]$/.test(parent.textContent.trim()) && parent.children.length === 1;
            var options = cellFormat ? { size: cellFormat.size, bold: cellFormat.header } : {};
            if (heading) options.font = HEAD_FONT;
            if (subtitle || parent.matches('.org')) options.color = '475569';
            var children = nodes.flatMap(function(n) { return runs(n, options); });
            if (!children.length) return null;
            if (!cellFormat && heading) {
                var level = tag === 'H2' || !major ? 1 : 2;
                if (level === 1) { major++; minor = equation = 0; } else minor++;
                var label = parent.textContent.trim().replace(/^(?:[一二三四五六七八九十]+、|[①-⑳]|\d+\.\d+\s+)\s*/, '');
                var number = level === 1 ? String(major) : major + '.' + minor;
                var entry = {id:'Section' + chapters.length, text:number + '  ' + label, level:level};
                chapters.push(entry);
                caption = label;
                style = 'Heading' + level;
                children = [new D.Bookmark({id:entry.id,children:[new D.TextRun({text:entry.text})]})];
            }
            if (!cellFormat && !heading && major && (formula || parent.closest('.step')) &&
                /[=＝]/.test(parent.textContent) && parent.textContent.length < 90 && !parent.querySelector('div, h3')) {
                return equationRow(children, '(' + major + '-' + (++equation) + ')');
            }
            var before = heading ? (style === 'Heading1' ? 160 : 140) : 0;
            var after = heading ? before : cellFormat ? 0 : 60;
            return new D.Paragraph({ style: style, children: children,
                alignment: cellFormat ? cellFormat.align : title || subtitle ? D.AlignmentType.CENTER : D.AlignmentType.LEFT,
                pageBreakBefore: nextPage || undefined,
                keepNext: heading || sectionLabel || !!(cellFormat && cellFormat.keepNext),
                keepLines: heading || formula, widowControl: true,
                spacing: { before: before, after: after, line: cellFormat ? 255 : 360 },
                indent: !cellFormat && !formula && !heading && tag === 'P' ? { firstLine:480 } : undefined });
        }
        function columnWeights(rows, count) {
            var cells = Array.from(rows[0].cells);
            var labels = cells.map(function(c) { return c.textContent.trim(); });
            if (count === 2) return /^(序号|步骤)$/.test(labels[0]) ? [10,90] : [32,68];
            if (count === 3 && labels[0] === '序号') return [8,46,46];
            if (count === 3 && labels[2] === '单位') return [48,34,18];
            if (count === 4 && labels[0] === '序号') return [8,43,15,34];
            if (count === 5 && labels[0] === '序号' && labels[3] === '页码') return [8,29,20,12,31];
            // Bound long descriptions so one cell cannot squeeze every other column.
            var weights = Array(count).fill(4);
            rows.forEach(function(row) {
                var column = 0;
                Array.from(row.cells).forEach(function(cell) {
                    if (cell.colSpan === 1) {
                        var text = cell.textContent.trim().replace(/[^\x00-\x7F]/g, 'xx');
                        weights[column] = Math.max(weights[column], Math.min(text.length, count > 6 ? 12 : 28));
                    }
                    column += cell.colSpan;
                });
            });
            return weights;
        }
        function table(el, availableWidth) {
            var rows = Array.from(el.rows);
            var count = Math.max(0, ...rows.map(function(r) { return Array.from(r.cells).reduce(function(n,c) { return n + c.colSpan; }, 0); }));
            if (!count) return null;
            var weights = columnWeights(rows, count);
            var total = weights.reduce(function(a,b) { return a+b; },0);
            var widths = weights.map(function(w) { return Math.floor(availableWidth*w/total); });
            widths[widths.length-1] += availableWidth - widths.reduce(function(a,b) { return a+b; },0);
            var border = { style:D.BorderStyle.NONE, size:0, color:'000000' };
            var edge = { style:D.BorderStyle.SINGLE, size:12, color:'000000' };
            return new D.Table({ width: { size: availableWidth, type: D.WidthType.DXA }, columnWidths: widths, layout: D.TableLayoutType.FIXED,
                borders: { top:edge,bottom:edge,left:border,right:border,insideHorizontal:border,insideVertical:border },
                rows: rows.map(function(row, index) {
                    var header = index === 0 && Array.from(row.cells).some(function(c) { return c.tagName === 'TH'; });
                    var column = 0;
                    return new D.TableRow({ tableHeader: header, cantSplit: row.textContent.length < 700, children: Array.from(row.cells).map(function(cell) {
                        var width = widths.slice(column,column+cell.colSpan).reduce(function(a,b) { return a+b; },0); column += cell.colSpan;
                        var value = cell.textContent.trim();
                        var isLabel = cell.tagName === 'TH' || cell.classList.contains('lab');
                        var numeric = /^[+−–-]?[\d.,]+(?:%|‰)?$/.test(value);
                        var indexColumn = column === 1 && /^(序号|步骤)$/.test(rows[0].cells[0].textContent.trim());
                        var centered = header || indexColumn;
                        var padding = count > 7 ? 45 : 90;
                        var format = { availableWidth: width - 2*padding, size: count > 7 ? 18 : 21, header: isLabel,
                            align: centered ? D.AlignmentType.CENTER : numeric ? D.AlignmentType.RIGHT : D.AlignmentType.LEFT,
                            keepNext: header };
                        var children = blocks(cell, format);
                        if (!children.length || !(children[children.length-1] instanceof D.Paragraph)) children.push(new D.Paragraph({ style: 'TableText', keepNext: format.keepNext, spacing:{after:0} }));
                        return new D.TableCell({ children: children, width: { size: width, type: D.WidthType.DXA }, columnSpan: cell.colSpan,
                            borders: header ? { bottom:{style:D.BorderStyle.SINGLE,size:4,color:'000000'} } : undefined,
                            rowSpan: cell.rowSpan > 1 ? cell.rowSpan : undefined, verticalAlign: D.VerticalAlign.CENTER,
                            margins: { top:55, bottom:55, left:padding, right:padding } });
                    }) });
                }) });
        }
        function blocks(parent, inTable) {
            var out = [], pending = [];
            function addParagraph(nodes, parent) {
                var p = paragraph(nodes, parent, inTable);
                if (p) { out.push(p); nextPage = false; }
            }
            function flush() { if (pending.some(function(n) { return n.textContent.trim(); })) { addParagraph(pending,parent); } pending=[]; }
            Array.from(parent.childNodes).forEach(function(n) {
                if (n.nodeType === 1 && /^(SCRIPT|STYLE|BUTTON|SVG|CANVAS)$/.test(n.tagName)) return;
                if (n.nodeType === 1 && (n.classList.contains('footer') || n.classList.contains('proc-copy-msg'))) return;
                if (!isBlock(n)) { pending.push(n); return; }
                flush();
                if (n.style.pageBreakAfter === 'always' || n.classList.contains('page-break')) {
                    if (n.textContent.trim() && n.textContent.trim() !== '\u00a0') out=out.concat(blocks(n,inTable));
                    nextPage = true; return;
                }
                if (n.tagName === 'TABLE') {
                    if (out[out.length-1] instanceof D.Table) {
                        out.push(new D.Paragraph({ spacing:{before:0,after:0,line:100,lineRule:D.LineRuleType.EXACT} }));
                    }
                    var t = table(n, inTable ? inTable.availableWidth : WIDTH);
                    if (t && !inTable) {
                        out.push(new D.Paragraph({alignment:center,keepNext:true,spacing:{before:100,after:80},
                            children:[new D.TextRun({text:'表' + (++tableIndex) + '  ' + (n.caption?.textContent || caption || '工程信息'), size:21})]}));
                    }
                    if (t) out.push(t);
                    return;
                }
                if (Array.from(n.childNodes).some(isBlock)) out=out.concat(blocks(n,inTable));
                else { if (n.textContent.trim()) addParagraph(Array.from(n.childNodes),n); }
            }); flush(); return out;
        }
        var content = blocks(dom.body, false);
        var page = {size:{width:11906,height:16838},
            margin:{top:1440,bottom:1440,left:1797,right:1797,header:720,footer:720}};
        var header = new D.Header({children:[new D.Paragraph({alignment:center,
            border:{bottom:{style:D.BorderStyle.SINGLE,size:4,color:'000000'}},
            children:[new D.TextRun({text:name,font:FONT,size:18})]})]});
        var footer = new D.Footer({children:[new D.Paragraph({alignment:center,
            children:[new D.TextRun({children:[D.PageNumber.CURRENT],size:20})]})]});
        return new D.Document({creator:'结构计算工具箱',title:name,features:{updateFields:true},
            styles:{default:{document:{run:{font:FONT,size:24},paragraph:{spacing:{after:0,line:360}}}},paragraphStyles:[
                {id:'Title',name:'计算书标题',basedOn:'Normal',run:{font:HEAD_FONT,size:44,bold:true}},
                {id:'Heading1',name:'heading 1',basedOn:'Normal',next:'Normal',run:{font:HEAD_FONT,size:32,bold:true},paragraph:{outlineLevel:0,keepNext:true}},
                {id:'Heading2',name:'heading 2',basedOn:'Normal',next:'Normal',run:{font:HEAD_FONT,size:28,bold:true},paragraph:{outlineLevel:1,keepNext:true}},
                {id:'TableText',name:'表格正文',basedOn:'Normal',run:{font:FONT,size:21}},
                {id:'FormulaText',name:'计算公式',basedOn:'Normal',run:{font:FONT,size:22}},
                {id:'ReferenceText',name:'依据说明',basedOn:'Normal',run:{font:FONT,size:20}}
            ]}, sections:[
                {properties:{page:page},children:frontMatter()},
                {properties:{type:D.SectionType.NEXT_PAGE,page:Object.assign({},page,{pageNumbers:{start:1}})},
                    headers:{default:header},footers:{default:footer},children:content}
            ]});
    }
    window.buildNativeWordDocument = build;
    var busy = false;
    window.downloadNativeWord = async function(name, html) {
        if (busy) return;
        busy = true;
        var buttons = Array.from(document.querySelectorAll('#btn-export, #uxWord'));
        var labels = buttons.map(function(b) { var label=b.textContent;b.disabled=true;b.textContent='正在生成…';return label; });
        try {
            var blob = await window.docx.Packer.toBlob(build(html,name));
            var url=URL.createObjectURL(blob),a=document.createElement('a');
            a.href=url;a.download=String(name).replace(/\.docx?$/i,'').replace(/计算计算书$/, '计算书')+'.docx';document.body.appendChild(a);a.click();a.remove();
            setTimeout(function(){URL.revokeObjectURL(url);},30000);
        } catch (err) { console.error('Word export failed:',err);alert('Word 导出失败：'+err.message); }
        finally { busy=false;buttons.forEach(function(b,i) { b.disabled=false;b.textContent=labels[i]; }); }
    };
})();
