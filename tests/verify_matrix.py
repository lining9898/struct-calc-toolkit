"""Exercise the static production bundle at two widths and print every tool."""
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from threading import Thread
import os
from playwright.sync_api import sync_playwright

root = Path(os.getenv("BUILD_DIR", Path(__file__).resolve().parents[1]))


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def verify_steel(page):
    from random import Random
    from math import isclose, hypot

    def run(prefix, key, **values):
        return page.evaluate("""([prefix,key,values]) => {
            for (const [name,value] of Object.entries(values)) {
                document.getElementById(prefix+'_'+name).value = value;
            }
            document.getElementById(prefix+'_calc').click();
            return window[key];
        }""", [prefix, key, values])

    page.evaluate("goTool('anchor-bolt')")
    for shear, ok in [(240, True), (-240, True), (-241, False)]:
        r = run('ab', '_AB_RESULT', M=0, V=shear)
        assert r['sigma_cmax'] == 4 and r['T_bolt'] == 0 and r['allOk'] is ok
    assert run('ab', '_AB_RESULT', N=0) is None
    assert run('ab', '_AB_RESULT', N=600, z=150) is None

    rng = Random(55008)
    page.evaluate("goTool('bolt')")
    for _ in range(50):
        rows, cols = rng.randint(2, 9), rng.randint(1, 5)
        n = rows * cols
        x, y, m = [rng.uniform(-500, 500) for _ in range(3)]
        r = run('bl', '_BOLT_RESULT', n=n, row=rows, N=x, V=y, M=m)
        arms = [(i - (rows-1)/2)*80 for i in range(rows)] * cols
        demand = max(100/n + m*1000*a/sum(b*b for b in arms) for a in arms)
        assert isclose(r['Nt_max'], demand) and isclose(r['Nv_one'], hypot(x, y)/n)
    assert run('bl', '_BOLT_RESULT', n=6, row=1, M=0, N=0, V=600)['Nv_one'] == 100
    for invalid in [dict(M=1), dict(M=0, row=4), dict(row=2, n=6.5),
                    dict(n=6, grade='4.6')]:
        assert run('bl', '_BOLT_RESULT', **invalid) is None
        assert not page.locator('#bl_proc').text_content()
    page.evaluate("goTool('weld')")
    for sign in (-1, 1):
        r = run('wd', '_WD_RESULT', M=sign*20)
        edge = max(abs(80000/2240 + k*20e6*100/(2*5.6*200**3/12)) for k in (-1, 1))
        assert isclose(r['stress'], hypot(edge/1.22, 150000/2240))
    assert run('wd', '_WD_RESULT', T=1) is None
    assert run('wd', '_WD_RESULT', T=0, electrode='E43') is None
    r = run('wd', '_WD_RESULT', type='butt', n=1, electrode='E50', M=-5)
    assert isclose(r['stress'], 150000/1600 + 5e6*6/(8*200**2))
    page.evaluate("goTool('steel-column')")
    a = run('scc', '_STEEL_COLUMN_RESULT')
    b = run('scc', '_STEEL_COLUMN_RESULT', Mx=-120, My=-20, V=-80)
    for field in ('sigma_strength', 'tau', 'sigma_inplane', 'sigma_outplane'):
        assert a[field] == b[field] > 0
    assert run('scc', '_STEEL_COLUMN_RESULT', Ly=0) is None
    assert run('scc', '_STEEL_COLUMN_RESULT', Ly=2, secClass='c') is None
    assert run('scc', '_STEEL_COLUMN_RESULT', secClass='b', N=1e9) is None


def verify_piles_and_spans(page):
    page.evaluate("goTool('pile-bearing')")
    for sign in (-1, 1):
        r = page.evaluate("""m => {
            pb_Mk.value = m; pb_calc.click(); return window._PB_RESULT;
        }""", sign*200)
        arms = [-2.25, -.75, .75, 2.25]
        reactions = [(3600 + 20*5.6*3.6*2)/4 + sign*200*x/sum(a*a for a in arms) for x in arms]
        assert abs(r['Nkmax'] - max(reactions)) < 1e-8
        assert abs(r['Nkmin'] - min(reactions)) < 1e-8
    assert page.evaluate('pb_Mk.value=-10000; pb_calc.click(); _PB_RESULT.Nkmin<0 && !_PB_RESULT.allOk')
    assert page.evaluate('pb_n.value=1; pb_calc.click(); _PB_RESULT===null')
    assert page.evaluate('pb_Mk.value=0; pb_calc.click(); _PB_RESULT.Nkmax===_PB_RESULT.Nk_avg')
    assert page.evaluate('pb_n.value=2.5; pb_calc.click(); _PB_RESULT===null')
    page.evaluate("goTool('pile-bearing-55003')")
    results = [page.evaluate("""m => {
        pb5_Mk.value=m; pb5_MEk.value=m; pb5_calc.click(); return pb5_result.innerText;
    }""", m) for m in (9000, -9000)]
    assert results[0] == results[1] and '抗拔' in results[0]
    page.evaluate("goTool('beam-cont')")
    page.locator('#cb_L0').fill('7.25')
    page.locator('#cb_n').fill('4')
    page.locator('#cb_n').press('Tab')
    assert page.locator('#cb_L0').input_value() == '7.25'
    assert page.locator('#cb_L3').count() == 1
    page.locator('#cb_reset').click()
    assert page.locator('#cb_L0').input_value() == '4.5'


def verify_conditions(page):
    # Switch conditions on the actual form, including return to the original input.
    def switch(tool, control, choice, visible, hidden):
        page.evaluate('id=>goTool(id)', tool)
        page.locator('#' + control).select_option(choice)
        for key in visible + hidden:
            field = page.locator('#' + key)
            assert field.count() == 1
            assert field.is_visible() == (key in visible), (tool, key)
            assert field.evaluate('x=>x.required') == (key in visible), (tool, key)

    for width in (375, 1440):
        page.set_viewport_size({'width': width, 'height': 900})
        page.evaluate("goTool('beam-rect')")
        page.locator('#r_AsP').fill('500')
        assert page.locator('#r_as2').is_visible()
        page.locator('#r_as2').fill('')
        page.locator('#r_calc').click()
        assert page.locator('#r_as2').get_attribute('aria-invalid') == 'true'
        page.locator('#r_AsP').fill('0')
        assert page.locator('#r_as2').is_hidden()
        page.locator('#r_calc').click()
        assert page.evaluate('_BR_RESULT.branch') == 'single'
        switch('steel-beam', 'sb_secType', 'custom', ['sb_h', 'sb_tf', 'sb_steel'], ['sb_hSection', 'sb_iSection'])
        switch('steel-column', 'scc_secType', 'I', ['scc_iSection', 'scc_Lx'], ['scc_hSection', 'scc_h'])
        switch('aac-wall', 'aw_seis', 'y', ['aw_amax', 'aw_psiW_seis'], [])
        page.locator('#aw_amax').fill('0.16')
        page.locator('#aw_seis').select_option('n')
        assert page.locator('#aw_amax').is_hidden()
        page.locator('#aw_seis').select_option('y')
        assert page.locator('#aw_amax').input_value() == '0.16'
        switch('weld', 'wd_dir', 'oblique', ['wd_theta'], [])
        switch('crack-width', 'cw_type', 'tee', ['cw_bf','cw_hf'], [])
        switch('bolt', 'bl_type', 'high_bear', ['bl_t','bl_steel'], ['bl_mu'])
        switch('punching', 'pc_shape', 'circ', ['pc_bc'], ['pc_hc','pc_aspect'])
        switch('rebar-pick', 'rp_mode', 'slab', ['rp_As'], ['rp_maxN'])
        assert 'mm²/m' in page.locator('label[for=rp_As]').text_content()
        switch('embed-plate', 'ep_loadCase', 'shear', ['ep_V'], ['ep_M','ep_N'])
        switch('seismic-perf', 'sp_seis_dir', 'v', ['sp_SEvk'], ['sp_SEhk'])
        switch('pile-bearing', 'pb_comp', 'yes', ['pb_etaC','pb_fak'], [])
        switch('floor-live', 'fl_member', 'slab', ['fl_cat'], ['fl_A','fl_floors'])
        switch('wind-snow', 'ws_calcMz', 'yes', ['ws_B','ws_H'], [])
        switch('bearing-cap', 'bc_type', 'strip', ['bc_b'], ['bc_l'])
        assert 'kN/m' in page.locator('label[for=bc_Fk]').text_content()
        for moment in (-30, 30):
            result = page.evaluate("""m=>{
                bc_b.value=2; bc_Fk.value=200; bc_Gk.value=40;
                bc_Mk.value=m; bc_calc.click(); return _BC_RESULT;
            }""", moment)
            # 1 m long by 2 m wide. W = I/y = (1*2³/12)/1.
            assert result['A'] == 2 and result['pkmax'] == 165
        assert page.evaluate('bc_Mk.value=240; bc_calc.click(); _BC_RESULT===null')
        page.locator('#bc_type').select_option('rect')
        assert page.locator('#bc_l').is_visible()
        assert page.locator('#bc_l').input_value() == '3.6'


def verify_numeric_edges(page, tools):
    total = 0
    for tool in tools:
        result = page.evaluate(r"""id => {
            goTool(id);
            const form = document.getElementById('view');
            const btn = form.querySelector('button[id$="_calc"]');
            const failures = [];
            let count = 0;
            if (btn) {
                for (const field of form.querySelectorAll('input[type=number]')) {
                    if (!field.isConnected || field.disabled || !field.id || !field.value) continue;
                    const original = field.value;
                    for (const value of ['', '0']) {
                        field.value = value;
                        btn.click();
                        count++;
                        const rows = form.querySelectorAll('.result-item,.proc-body');
                        if (Array.from(rows).some(row => /NaN|Infinity|undefined/.test(row.textContent))) {
                            failures.push([field.id, value]);
                        }
                    }
                    field.value = original;
                }
            }
            return {count, failures};
        }""", tool)
        total += result['count']
        assert not result['failures'], (tool, result)
    assert total > 0
    print(total, 'blank and zero input checks', flush=True)


def exercise(page):
    issues = []
    page.on('pageerror', lambda error: issues.append(str(error)))
    page.on('dialog', lambda d: (issues.append(d.message), d.dismiss()))
    page.goto(f'http://127.0.0.1:{server.server_port}/')
    page.evaluate("goTool('bolt')")
    page.locator('#bl_V').fill('50')
    page.evaluate("exportBook()")
    assert len(issues) == 1 and '重新计算' in issues[0], issues
    issues.clear()
    page.locator('#bl_calc').click()
    assert page.evaluate('canExportCalculation()')
    page.evaluate("goTool('isolation')")
    from math import pi, sqrt
    for count in [1, 4, 16, 36]:
        page.evaluate('n => {iso_n.value=n; iso_calc.click()}', count)
        # SI 复算，重量换成 N，单支座刚度换成 N/m。
        period = 2*pi*sqrt((60000000/9.81)/(count*1500000))
        assert f'{period:.3f} s' in page.locator('#iso_result').inner_text()
    page.evaluate('iso_n.value=2.5; iso_calc.click()')
    assert not page.locator('#iso_proc').text_content()
    verify_conditions(page)
    verify_steel(page)
    verify_piles_and_spans(page)
    tools = page.evaluate("Object.keys(TOOLS)")
    assert len(tools) >= 67
    verify_numeric_edges(page, tools)
    for width in (375, 1440):
        page.set_viewport_size({'width': width, 'height': 900})
        for tool in tools:
            page.evaluate('id => goTool(id)', tool)
            button = {'beam-rect-design': 'bd_calc', 'rebar-pick': 'rp_calc',
                      'l22zg401': 'l22_sel_calc'}.get(tool)
            if button:
                page.evaluate('id => document.getElementById(id).click()', button)
            page.evaluate('() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
            state = page.evaluate(r"""() => {
                const view = document.querySelector('#view');
                return [CUR_TOOL, document.documentElement.scrollWidth - innerWidth,
                    view.innerText.length, /NaN|Infinity|undefined/.test(view.innerText)];
            }""")
            if state[0] != tool or state[1] > 1 or not state[2] or state[3]:
                issues.append((width, tool, state))
            if width == 1440:
                pdf = page.pdf(format='A4', print_background=True)
                if not pdf.startswith(b'%PDF') or len(pdf) < 5000:
                    issues.append(('print', tool))
                if os.getenv('PRINT_DIR'):
                    Path(os.environ['PRINT_DIR'], tool + '.pdf').write_bytes(pdf)
    print(len(tools), 'tools', issues, flush=True)
    assert not issues


with ThreadingHTTPServer(('127.0.0.1', 0), partial(Quiet, directory=str(root))) as server:
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.getenv('CHROMIUM', '/usr/bin/chromium'))
            exercise(browser.new_page())
            browser.close()
    finally:
        server.shutdown()
