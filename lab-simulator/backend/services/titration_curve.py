"""
Theoretical titration curve generator.

Produces an SVG figure (matplotlib) showing the calculated pMetal vs.
volume-of-titrant curve for each implemented practice, with the student's
recorded endpoint marked against the theoretical equivalence point.

Practice 4 (Volhard): pAg vs V(KSCN)
  Back-titration of excess Ag⁺ with KSCN 0.08 M.
  Ksp(AgSCN) = 1.0 × 10⁻¹²

Practice 5 (Complexometry): pCa vs V(EDTA)
  Titration of total hardness (Ca²⁺/Mg²⁺) with EDTA 0.01 M at pH 10.
  K′f(CaY²⁻) at pH 10 = Kf × αY4⁻ = 10^10.65 × 0.36 ≈ 1.61 × 10¹⁰
"""

import io
import numpy as np
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import matplotlib.ticker as ticker


# ── Style ─────────────────────────────────────────────────────────────────────

_STYLE = {
    # Technical-instrument look, harmonised with the app UI (graphite text,
    # cool greys, a single instrument-blue accent, fine hairline grid).
    'figure.facecolor':    'white',
    'axes.facecolor':      'white',
    'axes.edgecolor':      '#5B6672',
    'axes.linewidth':      0.8,
    'axes.labelcolor':     '#1F262E',
    'axes.titlecolor':     '#1F262E',
    'axes.titleweight':    'bold',
    'axes.grid':           True,
    'axes.axisbelow':      True,
    'grid.color':          '#E1E6EB',
    'grid.linestyle':      '-',
    'grid.linewidth':      0.6,
    'grid.alpha':          1.0,
    'font.family':         'sans-serif',
    'font.sans-serif':     ['DejaVu Sans'],
    'mathtext.fontset':    'dejavusans',
    'font.size':           10,
    'axes.labelsize':      12,
    'axes.titlesize':      11,
    'xtick.labelsize':     9,
    'ytick.labelsize':     9,
    'xtick.color':         '#47515C',
    'ytick.color':         '#47515C',
    'xtick.direction':     'out',
    'ytick.direction':     'out',
    'xtick.major.size':    4,
    'ytick.major.size':    4,
    'xtick.major.width':   0.8,
    'ytick.major.width':   0.8,
    'legend.fontsize':     8.5,
    'legend.framealpha':   0.96,
    'legend.edgecolor':    '#D3D9DF',
    'legend.fancybox':     False,
    'legend.borderpad':    0.6,
    'lines.solid_capstyle': 'round',
}


def _finish_axes(fig):
    """Final technical styling applied to every curve (no data changes)."""
    for ax in fig.get_axes():
        for side in ('top', 'right'):
            ax.spines[side].set_visible(False)
        for side in ('left', 'bottom'):
            ax.spines[side].set_color('#5B6672')
        ax.grid(which='minor', color='#F0F3F5', linewidth=0.4)
        leg = ax.get_legend()
        if leg is not None:
            frame = leg.get_frame()
            frame.set_linewidth(0.8)
            frame.set_edgecolor('#D3D9DF')
            frame.set_facecolor('white')
            for t in leg.get_texts():
                t.set_color('#1F262E')


def _fig_to_bytes(fig, fmt: str = 'svg') -> bytes:
    _finish_axes(fig)
    buf = io.BytesIO()
    if fmt == 'png':
        fig.savefig(buf, format='png', bbox_inches='tight', dpi=180)
    else:
        fig.savefig(buf, format='svg', bbox_inches='tight')
    plt.close(fig)
    return buf.getvalue()


def _annotate_error(ax, recorded_vol, v_eq, y_pos, y_tip):
    """Red dashed annotation showing the student's error magnitude."""
    error_ml = recorded_vol - v_eq
    pct = abs(error_ml) / v_eq * 100 if v_eq else 0
    sign = '+' if error_ml >= 0 else ''
    label = f'{sign}{error_ml:.2f} mL  ({pct:.1f}%)'

    # Horizontal offset to keep label inside the axes
    x_text = recorded_vol + v_eq * 0.06
    ax.annotate(
        label,
        xy=(recorded_vol, y_tip),
        xytext=(x_text, y_pos),
        fontsize=8.5,
        color='#B3261E',
        arrowprops=dict(arrowstyle='->', color='#B3261E', lw=1.0),
        bbox=dict(boxstyle='square,pad=0.35', facecolor='#FBF3F2',
                  edgecolor='#D9ABA6', alpha=0.95),
        zorder=10,
    )


# ── Practice 3 ────────────────────────────────────────────────────────────────

def _curve_p3(recorded_vol: float, expected_vol: float, measured_value: float,
              fmt: str = 'svg') -> bytes:
    """
    Argentometric direct titration (Mohr).
    pCl = –log[Cl⁻]  vs.  V(AgNO₃) in mL.
    Ksp(AgCl) = 1.8 × 10⁻¹⁰

    Before eq.:  [Cl⁻] = (n_Cl – M_Ag·V) / (V0 + V)
    At     eq.:  [Cl⁻] = √Ksp
    After  eq.:  [Ag⁺] = (M_Ag·V – n_Cl) / (V0 + V);  [Cl⁻] = Ksp / [Ag⁺]
    """
    M_Ag     = 0.010          # mol/L
    Ksp_AgCl = 1.8e-10
    V0       = (measured_value or 10.0) + 0.2   # mL sample + indicator drops

    V_eq = expected_vol if expected_vol > 0 else 1e-6
    n_Cl = V_eq * M_Ag        # mmol of Cl⁻ in the sample

    V  = np.linspace(0.02, V_eq * 1.65, 3000)
    Vt = V0 + V

    before = V < V_eq
    after  = ~before

    Cl = np.empty_like(V)
    # Before equivalence: residual chloride (floor at solubility of AgCl)
    Cl_pre = (n_Cl - M_Ag * V[before]) / Vt[before]
    Cl[before] = np.maximum(Cl_pre, np.sqrt(Ksp_AgCl))
    # After equivalence: chloride limited by Ksp under excess Ag⁺
    Ag_post = np.maximum((M_Ag * V[after] - n_Cl) / Vt[after], np.sqrt(Ksp_AgCl))
    Cl[after] = Ksp_AgCl / Ag_post

    pCl = -np.log10(np.maximum(Cl, 1e-15))
    pCl = np.clip(pCl, 0, 10)

    # ── Plot ──────────────────────────────────────────────────────────────────
    plt.rcParams.update(_STYLE)
    fig, ax = plt.subplots(figsize=(8.5, 5))

    ax.plot(V, pCl, color='#1F5FAD', lw=2.0, zorder=3, label='Curva teórica')

    tol = 0.5
    ax.axvspan(V_eq - tol, V_eq + tol,
               alpha=0.10, color='#2E7D4F', zorder=1,
               label=f'Tolerancia ±{tol} mL')
    ax.axvline(V_eq, color='#2E7D4F', lw=1.6, ls='-', zorder=4,
               label=f'Punto de equivalencia  {V_eq:.2f} mL')
    ax.axvline(recorded_vol, color='#B3261E', lw=1.6, ls='--', zorder=4,
               label=f'Lectura del estudiante  {recorded_vol:.2f} mL')

    # Equivalence point marker: [Cl⁻] = √Ksp → pCl ≈ 4.87
    pCl_eq = -np.log10(np.sqrt(Ksp_AgCl))
    ax.plot(V_eq, pCl_eq, 'o', color='#2E7D4F',
            ms=8, zorder=5, markeredgecolor='white', markeredgewidth=1)

    _annotate_error(ax, recorded_vol, V_eq, y_pos=8.6, y_tip=7.0)

    ax.set_xlabel(r'$V_{\mathrm{AgNO_3}}\ /\ \mathrm{mL}$', labelpad=6)
    ax.set_ylabel(r'$\mathrm{p}[\mathrm{Cl}^{-}]$', labelpad=6)
    ax.set_title(
        f'Curva de Titulación — Argentometría (Método de Mohr)'
        f'  ($V_{{\\mathrm{{muestra}}}}$ = {measured_value:.0f} mL)\n'
        r'$\mathrm{Ag}^{+}\ +\ \mathrm{Cl}^{-}\ \longrightarrow\ \mathrm{AgCl}{\downarrow}$',
        pad=10,
    )
    ax.set_xlim(0, V_eq * 1.65)
    ax.set_ylim(0, 10)
    ax.xaxis.set_minor_locator(ticker.AutoMinorLocator(4))
    ax.yaxis.set_minor_locator(ticker.AutoMinorLocator(4))
    ax.tick_params(which='minor', length=2, color='#8B96A1')
    ax.legend(loc='upper left', framealpha=0.95)

    plt.tight_layout()
    return _fig_to_bytes(fig, fmt)


# ── Practice 4 ────────────────────────────────────────────────────────────────

def _curve_p4(recorded_vol: float, expected_vol: float, fmt: str = 'svg') -> bytes:
    """
    Argentometric back-titration (Volhard).
    pAg = –log[Ag⁺]  vs.  V(KSCN) in mL.

    Before eq.:  [Ag⁺] = (n_Ag_exc – M_KSCN·V) / (V0 + V)
    After  eq.:  [Ag⁺] = Ksp / [SCN⁻];  [SCN⁻] = (M_KSCN·V – n_Ag_exc) / (V0 + V)
    """
    M_KSCN    = 0.08          # mol/L
    Ksp_AgSCN = 1.0e-12
    V0        = 73.0          # mL (10 sample + 10 H₂O + 1 HNO₃ + 50 AgNO₃ + 1 NB + 1 indicator)

    # Moles of excess Ag⁺ (mmol → M when dividing by mL)
    n_Ag = expected_vol * M_KSCN          # mmol = mL × mol/L (units consistent at mL scale)

    V  = np.linspace(0.05, expected_vol * 1.65, 3000)
    Vt = V0 + V

    # Before equivalence
    before = V < expected_vol
    Ag_M_pre  = np.maximum((n_Ag - M_KSCN * V[before]) / Vt[before], 1e-15)

    # After equivalence
    after = ~before
    SCN_M     = np.maximum((M_KSCN * V[after] - n_Ag) / Vt[after], 1e-15)
    Ag_M_post = Ksp_AgSCN / SCN_M

    pAg = np.empty_like(V)
    pAg[before] = -np.log10(Ag_M_pre)
    pAg[after]  = -np.log10(Ag_M_post)
    pAg = np.clip(pAg, 0, 12)

    # ── Plot ──────────────────────────────────────────────────────────────────
    plt.rcParams.update(_STYLE)
    fig, ax = plt.subplots(figsize=(8.5, 5))

    ax.plot(V, pAg, color='#1F5FAD', lw=2.0, zorder=3,
            label='Curva teórica')

    tol = 0.5
    ax.axvspan(expected_vol - tol, expected_vol + tol,
               alpha=0.10, color='#2E7D4F', zorder=1,
               label=f'Tolerancia ±{tol} mL')
    ax.axvline(expected_vol, color='#2E7D4F', lw=1.6, ls='-', zorder=4,
               label=f'Punto de equivalencia  {expected_vol:.2f} mL')
    ax.axvline(recorded_vol, color='#B3261E', lw=1.6, ls='--', zorder=4,
               label=f'Lectura del estudiante  {recorded_vol:.2f} mL')

    # Equivalence point marker
    pAg_eq = -np.log10(np.sqrt(Ksp_AgSCN))   # = 6.0
    ax.plot(expected_vol, pAg_eq, 'o', color='#2E7D4F',
            ms=8, zorder=5, markeredgecolor='white', markeredgewidth=1)

    _annotate_error(ax, recorded_vol, expected_vol, y_pos=10.5, y_tip=8.5)

    ax.set_xlabel(r'$V_{\mathrm{KSCN}}\ /\ \mathrm{mL}$', labelpad=6)
    ax.set_ylabel(r'$\mathrm{p}[\mathrm{Ag}^{+}]$', labelpad=6)
    ax.set_title(
        'Curva de Titulación — Método de Volhard\n'
        r'$\mathrm{Ag}^{+}_{\mathrm{(exc)}}\ +\ \mathrm{SCN}^{-}\ \longrightarrow\ \mathrm{AgSCN}{\downarrow}\ +\ \mathrm{K}^{+}$',
        pad=10,
    )
    ax.set_xlim(0, expected_vol * 1.65)
    ax.set_ylim(0, 12)
    ax.xaxis.set_minor_locator(ticker.AutoMinorLocator(4))
    ax.yaxis.set_minor_locator(ticker.AutoMinorLocator(4))
    ax.tick_params(which='minor', length=2, color='#8B96A1')
    ax.legend(loc='upper left', framealpha=0.95)

    plt.tight_layout()
    return _fig_to_bytes(fig, fmt)


# ── Practice 5 ────────────────────────────────────────────────────────────────

def _curve_p5(recorded_vol: float, measured_value: float, fmt: str = 'svg') -> bytes:
    """
    Complexometric titration (EDTA, pH 10).
    pCa = –log[Ca²⁺]  vs.  V(EDTA) in mL.

    K′f(CaY²⁻) = Kf × αY4⁻ = 10^10.65 × 0.36 ≈ 1.61 × 10¹⁰

    Before eq.:  [Ca²⁺] ≈ (n_Ca – M_EDTA·V) / (V0 + V)   (K′f very large)
    At     eq.:  [Ca²⁺] = √([CaY] / K′f)
    After  eq.:  [Ca²⁺] = [CaY] / (K′f · [EDTA′])
    """
    M_EDTA   = 0.01
    Kf_prime = (10 ** 10.65) * 0.36        # ≈ 1.61e10

    V_sample = measured_value
    V0       = V_sample + 10.0             # sample + 10 mL pH-10 buffer
    V_eq     = 6.5 * measured_value / 100  # scales with sample volume
    n_Ca     = V_eq * M_EDTA              # mmol of total hardness

    V  = np.linspace(0.02, V_eq * 1.9, 3000)
    Vt = V0 + V

    before = V < V_eq - 0.005
    at_eq  = np.abs(V - V_eq) <= 0.005
    after  = V > V_eq + 0.005

    pCa = np.empty_like(V)

    # Before equivalence
    Ca_free  = np.maximum((n_Ca - M_EDTA * V[before]) / Vt[before], 1e-15)
    pCa[before] = -np.log10(Ca_free)

    # At equivalence
    CaY_eq   = n_Ca / Vt[at_eq]
    Ca_eq    = np.sqrt(np.maximum(CaY_eq / Kf_prime, 1e-30))
    pCa[at_eq] = -np.log10(np.maximum(Ca_eq, 1e-15))

    # After equivalence
    EDTA_exc = np.maximum((M_EDTA * V[after] - n_Ca) / Vt[after], 1e-15)
    CaY_post = n_Ca / Vt[after]
    Ca_post  = CaY_post / (Kf_prime * EDTA_exc)
    pCa[after] = -np.log10(np.maximum(Ca_post, 1e-15))

    pCa = np.clip(pCa, 0, 14)

    # ── Plot ──────────────────────────────────────────────────────────────────
    plt.rcParams.update(_STYLE)
    fig, ax = plt.subplots(figsize=(8.5, 5))

    ax.plot(V, pCa, color='#1F5FAD', lw=2.0, zorder=3,
            label='Curva teórica')

    tol = 0.3
    ax.axvspan(V_eq - tol, V_eq + tol,
               alpha=0.10, color='#2E7D4F', zorder=1,
               label=f'Tolerancia ±{tol} mL')
    ax.axvline(V_eq, color='#2E7D4F', lw=1.6, ls='-', zorder=4,
               label=f'Punto de equivalencia  {V_eq:.2f} mL')
    ax.axvline(recorded_vol, color='#B3261E', lw=1.6, ls='--', zorder=4,
               label=f'Lectura del estudiante  {recorded_vol:.2f} mL')

    # Equivalence point marker
    CaY_eq_scalar = n_Ca / (V0 + V_eq)
    Ca_eq_scalar  = np.sqrt(CaY_eq_scalar / Kf_prime)
    pCa_eq        = float(-np.log10(max(Ca_eq_scalar, 1e-15)))
    ax.plot(V_eq, pCa_eq, 'o', color='#2E7D4F',
            ms=8, zorder=5, markeredgecolor='white', markeredgewidth=1)

    y_max = float(pCa[V > V_eq * 0.1].max()) if any(V > V_eq * 0.1) else 12
    _annotate_error(ax, recorded_vol, V_eq,
                    y_pos=y_max * 0.92, y_tip=y_max * 0.72)

    ax.set_xlabel(r'$V_{\mathrm{EDTA}}\ /\ \mathrm{mL}$', labelpad=6)
    ax.set_ylabel(r'$\mathrm{p}[\mathrm{Ca}^{2+}]$', labelpad=6)
    ax.set_title(
        f'Curva de Titulación — Complejometría EDTA'
        f'  ($V_{{\\mathrm{{muestra}}}}$ = {measured_value:.0f} mL)\n'
        r'$\mathrm{Ca}^{2+}\ +\ \mathrm{HY}^{3-}\ \longrightarrow\ \mathrm{CaY}^{2-}\ +\ \mathrm{H}^{+}$',
        pad=10,
    )
    ax.set_xlim(0, V_eq * 1.9)
    ax.set_ylim(0, min(y_max * 1.08, 14))
    ax.xaxis.set_minor_locator(ticker.AutoMinorLocator(4))
    ax.yaxis.set_minor_locator(ticker.AutoMinorLocator(4))
    ax.tick_params(which='minor', length=2, color='#8B96A1')
    ax.legend(loc='upper left', framealpha=0.95)

    plt.tight_layout()
    return _fig_to_bytes(fig, fmt)


# ── Practice 2 ────────────────────────────────────────────────────────────────

def _curve_p2(recorded_vol: float, expected_vol: float, fmt: str = 'svg') -> bytes:
    """
    Saponification index — back-titration of the excess KOH with HCl 0.50 M.
    pH vs V(HCl). Strong base (excess KOH) neutralised by a strong acid (HCl).

    n(OH⁻ excess) = V_eq × M_HCl  (the HCl needed to neutralise the leftover KOH).
    Before eq.:  [OH⁻] = (n_OH − M_HCl·V) / (V0 + V) ;  pH = 14 − pOH
    After  eq.:  [H⁺]  = (M_HCl·V − n_OH) / (V0 + V) ;  pH = −log[H⁺]
    At eq. (strong acid + strong base): pH ≈ 7.
    """
    M_HCl = 0.50          # mol/L
    Kw    = 1.0e-14
    V0    = 50.0          # mL — alcoholic KOH + dissolved soap (approx. flask volume)

    V_eq = expected_vol if expected_vol > 0 else 1e-6
    n_OH = V_eq * M_HCl   # mmol of excess KOH

    V  = np.linspace(0.02, V_eq * 1.8, 3000)
    Vt = V0 + V

    before = V < V_eq
    after  = ~before

    H = np.empty_like(V)
    OH_pre = np.maximum((n_OH - M_HCl * V[before]) / Vt[before], 1e-14)
    H[before] = Kw / OH_pre
    H[after] = np.maximum((M_HCl * V[after] - n_OH) / Vt[after], 1e-14)

    pH = -np.log10(np.maximum(H, 1e-14))
    pH = np.clip(pH, 0, 14)

    # ── Plot ──────────────────────────────────────────────────────────────────
    plt.rcParams.update(_STYLE)
    fig, ax = plt.subplots(figsize=(8.5, 5))

    ax.plot(V, pH, color='#1F5FAD', lw=2.0, zorder=3, label='Curva teórica')

    tol = 0.5
    ax.axvspan(V_eq - tol, V_eq + tol,
               alpha=0.10, color='#2E7D4F', zorder=1,
               label=f'Tolerancia ±{tol} mL')
    ax.axvline(V_eq, color='#2E7D4F', lw=1.6, ls='-', zorder=4,
               label=f'Punto de equivalencia  {V_eq:.2f} mL')
    ax.axvline(recorded_vol, color='#B3261E', lw=1.6, ls='--', zorder=4,
               label=f'Lectura del estudiante  {recorded_vol:.2f} mL')

    # Phenolphthalein endpoint reference (~pH 8.3, where the fuchsia disappears)
    ax.axhline(8.3, color='#B0447A', lw=1.2, ls=':', zorder=2,
               label='Viraje fenolftaleína (pH ≈ 8.3)')

    # Equivalence point marker (strong acid–strong base → pH 7)
    ax.plot(V_eq, 7.0, 'o', color='#2E7D4F',
            ms=8, zorder=5, markeredgecolor='white', markeredgewidth=1)

    _annotate_error(ax, recorded_vol, V_eq, y_pos=12.4, y_tip=9.2)

    ax.set_xlabel(r'$V_{\mathrm{HCl}}\ /\ \mathrm{mL}$', labelpad=6)
    ax.set_ylabel(r'$\mathrm{pH}$', labelpad=6)
    ax.set_title(
        'Curva de Titulación — Índice de Saponificación\n'
        r'$\mathrm{KOH}_{\mathrm{(exc)}}\ +\ \mathrm{HCl}\ \longrightarrow\ \mathrm{KCl}\ +\ \mathrm{H_2O}$',
        pad=10,
    )
    ax.set_xlim(0, V_eq * 1.8)
    ax.set_ylim(0, 14)
    ax.xaxis.set_minor_locator(ticker.AutoMinorLocator(4))
    ax.yaxis.set_minor_locator(ticker.AutoMinorLocator(4))
    ax.tick_params(which='minor', length=2, color='#8B96A1')
    # Lower-left is empty for a descending pH curve (pH ≈ 13 plateau sits on top),
    # so the legend never collides with the error annotation near the equivalence.
    ax.legend(loc='lower left', framealpha=0.95)

    plt.tight_layout()
    return _fig_to_bytes(fig, fmt)


# ── Practice 6 ────────────────────────────────────────────────────────────────

def _curve_p6(recorded_vol: float, expected_vol: float, measured_value: float,
              fmt: str = 'svg') -> bytes:
    """
    Complexometric titration of Mg²⁺ with EDTA 0.10 M at pH 10
    (purity of MgCl₂·6H₂O — 25 mL aliquot of the 250 mL solution).
    pMg = –log[Mg²⁺]  vs.  V(EDTA) in mL.

    K′f(MgY²⁻) = Kf × αY4⁻ = 10^8.79 × 0.36 ≈ 2.2 × 10⁸

    Before eq.:  [Mg²⁺] ≈ (n_Mg – M_EDTA·V) / (V0 + V)
    At     eq.:  [Mg²⁺] = √([MgY] / K′f)
    After  eq.:  [Mg²⁺] = [MgY] / (K′f · [EDTA′])
    """
    M_EDTA   = 0.10
    Kf_prime = (10 ** 8.79) * 0.36         # ≈ 2.2e8

    V0   = 25.0 + 10.0                     # 25 mL aliquot + 10 mL pH-10 buffer
    V_eq = expected_vol if expected_vol > 0 else 1e-6
    n_Mg = V_eq * M_EDTA                   # mmol of Mg²⁺ in the aliquot

    V  = np.linspace(0.02, V_eq * 1.6, 3000)
    Vt = V0 + V

    before = V < V_eq - 0.005
    at_eq  = np.abs(V - V_eq) <= 0.005
    after  = V > V_eq + 0.005

    pMg = np.empty_like(V)

    # Before equivalence
    Mg_free = np.maximum((n_Mg - M_EDTA * V[before]) / Vt[before], 1e-15)
    pMg[before] = -np.log10(Mg_free)

    # At equivalence
    MgY_eq = n_Mg / Vt[at_eq]
    Mg_eq  = np.sqrt(np.maximum(MgY_eq / Kf_prime, 1e-30))
    pMg[at_eq] = -np.log10(np.maximum(Mg_eq, 1e-15))

    # After equivalence
    EDTA_exc = np.maximum((M_EDTA * V[after] - n_Mg) / Vt[after], 1e-15)
    MgY_post = n_Mg / Vt[after]
    Mg_post  = MgY_post / (Kf_prime * EDTA_exc)
    pMg[after] = -np.log10(np.maximum(Mg_post, 1e-15))

    pMg = np.clip(pMg, 0, 12)

    # ── Plot ──────────────────────────────────────────────────────────────────
    plt.rcParams.update(_STYLE)
    fig, ax = plt.subplots(figsize=(8.5, 5))

    ax.plot(V, pMg, color='#1F5FAD', lw=2.0, zorder=3,
            label='Curva teórica')

    tol = 0.3
    ax.axvspan(V_eq - tol, V_eq + tol,
               alpha=0.10, color='#2E7D4F', zorder=1,
               label=f'Tolerancia ±{tol} mL')
    ax.axvline(V_eq, color='#2E7D4F', lw=1.6, ls='-', zorder=4,
               label=f'Punto de equivalencia  {V_eq:.2f} mL')
    ax.axvline(recorded_vol, color='#B3261E', lw=1.6, ls='--', zorder=4,
               label=f'Lectura del estudiante  {recorded_vol:.2f} mL')

    # Equivalence point marker
    MgY_eq_scalar = n_Mg / (V0 + V_eq)
    Mg_eq_scalar  = np.sqrt(MgY_eq_scalar / Kf_prime)
    pMg_eq        = float(-np.log10(max(Mg_eq_scalar, 1e-15)))
    ax.plot(V_eq, pMg_eq, 'o', color='#2E7D4F',
            ms=8, zorder=5, markeredgecolor='white', markeredgewidth=1)

    y_max = float(pMg[V > V_eq * 0.1].max()) if any(V > V_eq * 0.1) else 10
    _annotate_error(ax, recorded_vol, V_eq,
                    y_pos=y_max * 0.92, y_tip=y_max * 0.72)

    ax.set_xlabel(r'$V_{\mathrm{EDTA}}\ /\ \mathrm{mL}$', labelpad=6)
    ax.set_ylabel(r'$\mathrm{p}[\mathrm{Mg}^{2+}]$', labelpad=6)
    ax.set_title(
        f'Curva de Titulación — Pureza de MgCl₂·6H₂O'
        f'  ($m_{{\\mathrm{{muestra}}}}$ = {measured_value:.3f} g, alícuota 25 mL)\n'
        r'$\mathrm{Mg}^{2+}\ +\ \mathrm{HY}^{3-}\ \longrightarrow\ \mathrm{MgY}^{2-}\ +\ \mathrm{H}^{+}$',
        pad=10,
    )
    ax.set_xlim(0, V_eq * 1.6)
    ax.set_ylim(0, min(y_max * 1.08, 12))
    ax.xaxis.set_minor_locator(ticker.AutoMinorLocator(4))
    ax.yaxis.set_minor_locator(ticker.AutoMinorLocator(4))
    ax.tick_params(which='minor', length=2, color='#8B96A1')
    ax.legend(loc='upper left', framealpha=0.95)

    plt.tight_layout()
    return _fig_to_bytes(fig, fmt)


# ── Practice 7 ────────────────────────────────────────────────────────────────

def _curve_p7(recorded_vol: float, expected_vol: float, measured_value: float,
              fmt: str = 'svg') -> bytes:
    """
    Redox titration of H₂O₂ with KMnO₄ 0.10 N in sulfuric medium.
    E (V vs. EEH)  vs.  V(KMnO₄) in mL.

    2 MnO₄⁻ + 5 H₂O₂ + 6 H⁺ → 2 Mn²⁺ + 5 O₂ + 8 H₂O
    Simplifications: [H⁺] ≈ 1 M and p(O₂) ≈ 1 atm (O₂ escapes as it forms).

    Before eq.:  E = E°(O₂/H₂O₂) + (0.05916/2)·log(1 / [H₂O₂])
    At     eq.:  E = (2·E°(O₂/H₂O₂) + 5·E°(MnO₄⁻/Mn²⁺)) / 7
    After  eq.:  E = E°(MnO₄⁻/Mn²⁺) + (0.05916/5)·log([MnO₄⁻] / [Mn²⁺])
    """
    N_KMnO4 = 0.10
    E0_O2   = 0.695    # O₂ + 2H⁺ + 2e⁻ → H₂O₂
    E0_Mn   = 1.51     # MnO₄⁻ + 8H⁺ + 5e⁻ → Mn²⁺ + 4H₂O

    V0   = (measured_value or 2.0) + 10.0   # aliquot + 10 mL H₂SO₄ 10 %
    V_eq = expected_vol if expected_vol > 0 else 1e-6
    eq_total = V_eq * N_KMnO4               # meq of H₂O₂ in the aliquot

    V  = np.linspace(0.05, V_eq * 1.3, 3000)
    Vt = V0 + V

    before = V < V_eq - 0.005
    at_eq  = np.abs(V - V_eq) <= 0.005
    after  = V > V_eq + 0.005

    E = np.empty_like(V)

    # Before equivalence — O₂/H₂O₂ couple (H₂O₂ remaining, 2 e⁻ per molecule)
    H2O2 = np.maximum((eq_total - N_KMnO4 * V[before]) / 2 / Vt[before], 1e-12)
    E[before] = E0_O2 + (0.05916 / 2) * np.log10(1.0 / H2O2)

    # At equivalence
    E_eq = (2 * E0_O2 + 5 * E0_Mn) / 7
    E[at_eq] = E_eq

    # After equivalence — MnO₄⁻/Mn²⁺ couple (5 e⁻)
    MnO4 = np.maximum((N_KMnO4 * V[after] - eq_total) / 5 / Vt[after], 1e-12)
    Mn2  = eq_total / 5 / Vt[after]
    E[after] = E0_Mn + (0.05916 / 5) * np.log10(MnO4 / Mn2)

    # ── Plot ──────────────────────────────────────────────────────────────────
    plt.rcParams.update(_STYLE)
    fig, ax = plt.subplots(figsize=(8.5, 5))

    ax.plot(V, E, color='#9C1F7A', lw=2.0, zorder=3, label='Curva teórica')

    tol = 0.3
    ax.axvspan(V_eq - tol, V_eq + tol, alpha=0.10, color='#2E7D4F', zorder=1,
               label=f'Tolerancia ±{tol} mL')
    ax.axvline(V_eq, color='#2E7D4F', lw=1.6, ls='-', zorder=4,
               label=f'Punto de equivalencia  {V_eq:.2f} mL')
    ax.axvline(recorded_vol, color='#B3261E', lw=1.6, ls='--', zorder=4,
               label=f'Lectura del estudiante  {recorded_vol:.2f} mL')
    ax.plot(V_eq, E_eq, 'o', color='#2E7D4F', ms=8, zorder=5,
            markeredgecolor='white', markeredgewidth=1)

    y_min = float(E.min()) - 0.05
    y_max = float(E.max()) + 0.08
    _annotate_error(ax, recorded_vol, V_eq,
                    y_pos=y_min + (y_max - y_min) * 0.55,
                    y_tip=y_min + (y_max - y_min) * 0.35)

    ax.set_xlabel(r'$V_{\mathrm{KMnO_4}}\ /\ \mathrm{mL}$', labelpad=6)
    ax.set_ylabel(r'$E\ /\ \mathrm{V}\ (\mathrm{vs.\ EEH})$', labelpad=6)
    ax.set_title(
        f'Curva de Titulación — H₂O₂ en agua oxigenada'
        f'  ($V_{{\\mathrm{{muestra}}}}$ = {measured_value:.0f} mL, KMnO₄ 0.10 N)\n'
        r'$2\,\mathrm{MnO_4^-}\ +\ 5\,\mathrm{H_2O_2}\ +\ 6\,\mathrm{H^+}\ \longrightarrow\ '
        r'2\,\mathrm{Mn^{2+}}\ +\ 5\,\mathrm{O_2}\ +\ 8\,\mathrm{H_2O}$',
        pad=10,
    )
    ax.set_xlim(0, V_eq * 1.3)
    ax.set_ylim(y_min, y_max)
    ax.xaxis.set_minor_locator(ticker.AutoMinorLocator(4))
    ax.yaxis.set_minor_locator(ticker.AutoMinorLocator(4))
    ax.tick_params(which='minor', length=2, color='#8B96A1')
    ax.legend(loc='upper left', framealpha=0.95)

    plt.tight_layout()
    return _fig_to_bytes(fig, fmt)


# ── Public API ─────────────────────────────────────────────────────────────────

def generate_titration_curve(practice_id: int, session_data: dict, fmt: str = 'svg') -> bytes:
    """
    Return image bytes (SVG or PNG) for the theoretical titration curve.
    session_data must contain 'recorded_volume', 'expected_volume',
    and (for P5) 'measured_value'.
    fmt: 'svg' (default) or 'png'
    """
    recorded_vol   = session_data.get('recorded_volume') or 0.0
    expected_vol   = session_data.get('expected_volume') or 0.0
    measured_value = session_data.get('measured_value') or 100.0

    if practice_id == 2:
        return _curve_p2(recorded_vol, expected_vol, fmt)
    if practice_id == 3:
        return _curve_p3(recorded_vol, expected_vol, measured_value, fmt)
    if practice_id == 4:
        return _curve_p4(recorded_vol, expected_vol, fmt)
    if practice_id == 5:
        return _curve_p5(recorded_vol, measured_value, fmt)
    if practice_id == 6:
        return _curve_p6(recorded_vol, expected_vol, measured_value, fmt)
    if practice_id == 7:
        return _curve_p7(recorded_vol, expected_vol, measured_value, fmt)

    raise ValueError(f"Curva de titulación no disponible para práctica {practice_id}")
