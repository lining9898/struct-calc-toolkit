/* 工况只改变字段的可见性，切换回来保留用户填写的数值。 */
(function () {
    'use strict';
    var root = document.getElementById('view');
    var optional = new Set(['aw_d_outer','aw_n_outer','aw_as_outer','rh_b','rh_h']);
    var hints = {
        bc_Fk:'条形基础输入每延米轴力，矩形基础输入总轴力。均采用标准组合。',
        bc_Mk:'条形基础按横向偏心，矩形基础按长边方向偏心。若已含水平力附加弯矩，Vk 填 0。',
        r_AsP:'单筋截面填 0，双筋截面填受压钢筋总面积。',
        r_as2:'从受压边缘量至受压钢筋合力点。',
        pc_bc:'矩形柱填短边，圆形柱填直径。',
        pc_aspect:'按柱截面长边除以短边填写。',
        pb_etaC:'采用承台效应时填写，需按实际地基和桩位复核。',
        pb_Bx:'沿单列桩排列方向，须容纳全部桩径和间距。',
        bl_V:'填剪切面内垂直于 N 的力。无横向剪力填 0。',
        bl_row:'相邻排按间距 p 等距布置，总数应能整除排数。',
        wd_T:'当前模型不含扭转，非零扭矩须另行验算。',
        wd_theta:'仅斜向角焊缝使用，取 0° 至 90°。',
        scc_bmx_c:'填正值，按实际弯矩分布确定。',
        iso_Kd:'每个支座的水平等效刚度，请核对 kN/mm 与 kN/m。',
        bw_hw:'从墙顶向下量。水位在墙顶填 0，无地下水填墙高。',
        ws_B:'垂直于风向的迎风面宽度。',
        ws_H:'自底部计算截面量至迎风面顶部。',
        rp_As:'梁柱填截面总面积，板墙填每米宽度的面积。'
    };
    function get(id) { return document.getElementById(id); }
    function value(id) { var field = get(id); return field && field.value; }
    function show(ids, active) {
        ids.split(' ').forEach(function(id) {
            var input = get(id);
            if (!input) return;
            input.closest('.field').hidden = !active;
        });
    }
    function conditions() {
        switch (window.CUR_TOOL) {
        case 'beam-rect': show('r_as2', Number(value('r_AsP')) > 0); break;
        case 'deflection': show('df_as2', Number(value('df_AsP')) > 0); break;
        case 'crack-width': show('cw_bf cw_hf', value('cw_type') !== 'rect'); break;
        case 'punching': show('pc_hc pc_aspect', value('pc_shape') === 'rect'); break;
        case 'bearing-cap':
            var strip = value('bc_type') === 'strip';
            show('bc_l', !strip);
            ['bc_Fk','bc_Gk','bc_Mk','bc_Vk'].forEach(function(id) {
                var span = get(id).closest('.field').querySelector('label span');
                var u = id === 'bc_Mk' ? 'kN·m' : 'kN';
                var unit = '(' + u + (strip ? '/m' : '') + ')';
                if (span.textContent !== unit) span.textContent = unit;
            });
            break;
        case 'soft-underlayer': show('su_l', value('su_type') !== 'strip'); break;
        case 'pile-bearing': show('pb_etaC pb_fak', value('pb_comp') === 'yes'); break;
        case 'steel-column': show('scc_bmx_c', value('scc_bmx') === 'custom'); break;
        case 'bolt':
            show('bl_mu', value('bl_type') === 'high_fric');
            show('bl_t bl_steel', value('bl_type') !== 'high_fric');
            break;
        case 'weld':
            var fillet = value('wd_type') === 'fillet';
            show('wd_dir', fillet);
            show('wd_theta', fillet && value('wd_dir') === 'oblique');
            var label = get('wd_hf').closest('.field').querySelector('label');
            var text = fillet ? '焊脚尺寸 hf ' : '对接板厚 t ';
            if (label.firstChild.nodeValue !== text) {
                var unit = label.querySelector('span');
                label.replaceChildren(text, unit);
            }
            break;
        case 'aac-wall': show('aw_amax aw_eta aw_eta_cat aw_state aw_xi aw_psiW_seis', value('aw_seis') === 'y'); break;
        case 'anchor': show('an_amax', value('an_seis') === 'y'); break;
        case 'basement-wall':
            show('bw_k0', value('bw_active') === 'k0');
            show('bw_phi', value('bw_active') !== 'k0');
            show('bw_c', !['k0','rankine'].includes(value('bw_active')));
            break;
        case 'embed-plate':
            show('ep_N', value('ep_loadCase') !== 'shear');
            show('ep_V', value('ep_loadCase') !== 'tension');
            show('ep_M', value('ep_loadCase') === 'bend');
            break;
        case 'rebar-pick':
            var beam = value('rp_mode') === 'beam';
            show('rp_maxN', beam);
            var unitSpan = get('rp_As').closest('.field').querySelector('label span');
            var unitText = beam ? '(mm²)' : '(mm²/m)';
            if (unitSpan.textContent !== unitText) unitSpan.textContent = unitText;
            break;
        case 'masonry-seismic':
            show('ms_Ac ms_ft ms_Asc ms_fyc', value('ms_col') !== 'none' || value('ms_type') !== 'brick');
            show('ms_Ash ms_fyh', value('ms_rebar') === 'yes');
            break;
        case 'seismic-perf':
            show('sp_SEhk', value('sp_seis_dir') !== 'v');
            show('sp_SEvk', value('sp_seis_dir') !== 'h');
            show('sp_Swk', Number(value('sp_wind_ctrl')) !== 0);
            break;
        case 'floor-live':
            show('fl_floors', value('fl_member') === 'column');
            show('fl_A', value('fl_member') !== 'slab');
            break;
        case 'wind-snow': show('ws_B ws_H', value('ws_calcMz') === 'yes'); break;
        }
    }

    function refresh() {
        conditions();
        var first = root.querySelector('.field');
        if (first && !root.querySelector('.input-key')) {
            var key = document.createElement('span');
            key.className = 'input-key';
            key.textContent = '* 必填，按当前工况填写';
            var heading = root.querySelector('.panel-title');
            if (heading) heading.append(key);
        }
        root.querySelectorAll('.field input, .field select, #cb_spans input').forEach(function(input) {
            var field = input.closest('.field');
            var label = field && field.querySelector('label');
            var span = /^cb_([Lgq])(\d+)$/.exec(input.id);
            if (span) input.setAttribute('aria-label','第 ' + (Number(span[2])+1) + ' 跨' +
                {L:'跨度 (m)',g:'恒载 (kN/m)',q:'活载 (kN/m)'}[span[1]]);
            if (!label && !span) return;
            if (!input.id) input.id = 'param_' + (input.dataset.layer ?? input.dataset.span) + '_' + input.dataset.key;
            if (label) label.htmlFor = input.id;
            var active = !input.disabled && !input.readOnly && !input.closest('[hidden]');
            for (var el = input; active && el && el !== root; el = el.parentElement) {
                if (el.style.display === 'none') active = false;
            }
            input.required = active && !optional.has(input.id);
            if (input.type === 'number' && input.getAttribute('step') === '1' && !input.dataset.key)
                input.step = 'any';
            if (!input.required || input.value !== '') input.removeAttribute('aria-invalid');
            if (!field) return;
            if (input.type === 'number' && (!input.placeholder || input.dataset.unitHint) && input.required) {
                var unitLabel = label.querySelector('span');
                var suffix = unitLabel ? unitLabel.textContent.replace(/[()（）]/g, '').trim() : '';
                input.dataset.unitHint = "true";
                input.placeholder = suffix && suffix !== '—' ? '请输入数值（' + suffix + '）' : '请输入数值';
            }
            var hint = field.querySelector('.hint');
            if (hints[input.id]) {
                if (!hint) {
                    hint = document.createElement('div');
                    hint.className = 'hint';
                    field.append(hint);
                }
                if (hint.textContent !== hints[input.id]) hint.textContent = hints[input.id];
            }
            if (hint) {
                hint.id = input.id + '_help';
                input.setAttribute('aria-describedby',hint.id);
            }
        });
    }
    function markMissing(input) {
        if (input.required && input.validity.valueMissing) input.setAttribute('aria-invalid', 'true');
        else input.removeAttribute('aria-invalid');
    }
    root.addEventListener('focusout', function (event) {
        if (event.target.matches('input,select')) markMissing(event.target);
    });
    function guardIncomplete(event) {
        var scope = event.target.closest('form') || root;
        var first = Array.from(scope.querySelectorAll(':required:invalid')).find(function(input) {
            return input.validity.valueMissing && input.getClientRects().length;
        });
        if (!first) return;
        // 使用 type=button 的旧模块不会自动触发浏览器表单校验。
        event.preventDefault();
        event.stopPropagation();
        markMissing(first);
        first.reportValidity();
    }
    root.addEventListener('click', function(event) {
        if (event.target.closest('button[id$="_calc"]')) guardIncomplete(event);
    }, true);
    root.addEventListener('keydown', function(event) {
        if (event.key === 'Enter' && event.target.matches('input[type="number"]')) guardIncomplete(event);
    }, true);
    window.refreshInputConditions = refresh;
    root.addEventListener('change', refresh);
    root.addEventListener('input', function(e) {
        if (e.target.matches('input,select')) markMissing(e.target);
        if (['r_AsP','df_AsP'].includes(e.target.id)) refresh();
    });
    root.addEventListener('click', function(e) {
        if (e.target.closest('button')) refresh();
    });
})();
