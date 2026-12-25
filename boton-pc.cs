// Botón de chat del DJ para el PC. Mochy no deja que un módulo dibuje sobre él, así que esto es una ventana sin bordes que
// se coloca justo encima de la de Mochy, la sigue y se esconde con ella. No toca Mochy. Solo aparece con el módulo del DJ
// añadido y encendido, y el enlace del chat lo saca de ahí.
// Compilar (Windows ya trae el compilador) y usar: ver «El mini chat» en README.md
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Threading;

class Boton : Window
{
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr v, out Marco m);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr v);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr v);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr v, uint cual);
    [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr v, int que);
    [DllImport("user32.dll")] static extern int SetWindowLong(IntPtr v, int que, int valor);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr v, IntPtr tras, int x, int y, int an, int al, uint como);
    struct Marco { public int Izq, Arr, Der, Aba; }

    const int GWL_EXSTYLE = -20, WS_EX_TOPMOST = 0x8, WS_EX_TOOLWINDOW = 0x80;
    const uint GW_HWNDPREV = 3, SWP_NOSIZE = 1, SWP_NOZORDER = 4, SWP_NOACTIVATE = 0x10;
    const double MARGEN = 20;

    static readonly HttpClient red = new HttpClient { Timeout = TimeSpan.FromSeconds(8) };
    static readonly string modulos = Path.Combine(Environment.GetEnvironmentVariable("APPDATA"), "Mochy", "modules.json");
    string charla; // null: sin módulo no hay botón
    DateTime leidos;
    readonly Border panel;
    readonly TextBlock encargo, aviso;
    readonly DockPanel tira;
    readonly StackPanel mensajes = new StackPanel();
    readonly ScrollViewer rollo;
    readonly TextBox texto;
    IntPtr yo, mochy;
    DateTime buscado;
    string visto = "";

    static Brush Color(string c) { return (Brush)new BrushConverter().ConvertFromString(c); }

    static Button Pulsador(object dentro, double radio, string fondo, string tinta, string nombre)
    {
        var borde = new FrameworkElementFactory(typeof(Border));
        borde.SetValue(Border.CornerRadiusProperty, new CornerRadius(radio));
        borde.SetValue(Border.BackgroundProperty, Color(fondo));
        borde.SetValue(Border.BorderBrushProperty, Color("#33FFFFFF"));
        borde.SetValue(Border.BorderThicknessProperty, new Thickness(1));
        var centro = new FrameworkElementFactory(typeof(ContentPresenter));
        centro.SetValue(HorizontalAlignmentProperty, HorizontalAlignment.Center);
        centro.SetValue(VerticalAlignmentProperty, VerticalAlignment.Center);
        borde.AppendChild(centro);
        var b = new Button
        {
            Content = dentro,
            Foreground = Color(tinta),
            Cursor = Cursors.Hand,
            Template = new ControlTemplate(typeof(Button)) { VisualTree = borde },
        };
        AutomationProperties.SetName(b, nombre);
        return b;
    }

    static T En<T>(T que, Dock lado) where T : UIElement { DockPanel.SetDock(que, lado); return que; }

    Boton()
    {
        Title = "DJ";
        WindowStyle = WindowStyle.None;
        ResizeMode = ResizeMode.NoResize;
        AllowsTransparency = true; // lo transparente deja pasar los clics a Mochy
        Background = null;
        ShowInTaskbar = false;
        ShowActivated = false;
        Width = 330;
        Height = 500;
        Left = Top = -10000;
        FontFamily = new FontFamily("Segoe UI");
        FontSize = 14;
        Foreground = Color("#F5F5F5");

        encargo = new TextBlock { TextTrimming = TextTrimming.CharacterEllipsis, VerticalAlignment = VerticalAlignment.Center, Foreground = Color("#B4B4BA"), FontSize = 12.5 };
        var quitar = Pulsador("Quitar", 12, "#1AFFFFFF", "#F5F5F5", "Quitar el encargo");
        quitar.Width = 62;
        quitar.Height = 26;
        quitar.Click += async (s, e) => await Hablar("");
        tira = new DockPanel { Margin = new Thickness(14, 10, 10, 0), Visibility = Visibility.Collapsed };
        tira.Children.Add(En(quitar, Dock.Right));
        tira.Children.Add(encargo);

        texto = new TextBox { MaxLength = 200, Background = Brushes.Transparent, BorderThickness = new Thickness(0), Foreground = Foreground, CaretBrush = Foreground, VerticalContentAlignment = VerticalAlignment.Center };
        AutomationProperties.SetName(texto, "Tu petición");
        var enviar = Pulsador("Enviar", 18, "#F5F5F5", "#111111", "Enviar");
        enviar.Width = 70;
        enviar.Margin = new Thickness(8, 0, 0, 0);
        enviar.IsDefault = true; // Enter
        enviar.Click += async (s, e) =>
        {
            var dicho = texto.Text.Trim();
            if (dicho == "") return;
            texto.Clear();
            if (!await Hablar(dicho) && texto.Text == "") texto.Text = dicho; // no se pierde lo escrito
        };
        var abajo = new DockPanel { Margin = new Thickness(10), Height = 36 };
        abajo.Children.Add(En(enviar, Dock.Right));
        abajo.Children.Add(new Border { CornerRadius = new CornerRadius(18), Background = Color("#323235"), Padding = new Thickness(12, 0, 12, 0), Child = texto });

        aviso = new TextBlock { Foreground = Color("#FFB4A8"), FontSize = 12.5, Margin = new Thickness(14, 0, 14, 0), TextWrapping = TextWrapping.Wrap };
        rollo = new ScrollViewer { Content = mensajes, VerticalScrollBarVisibility = ScrollBarVisibility.Hidden, Margin = new Thickness(12, 10, 12, 4) };
        var todo = new DockPanel();
        todo.Children.Add(En(tira, Dock.Top));
        todo.Children.Add(En(abajo, Dock.Bottom));
        todo.Children.Add(En(aviso, Dock.Bottom));
        todo.Children.Add(rollo);
        panel = new Border { CornerRadius = new CornerRadius(18), Background = Color("#FA1B1B1D"), BorderBrush = Color("#24FFFFFF"), BorderThickness = new Thickness(1), Margin = new Thickness(0, 0, 0, 10), Child = todo, Visibility = Visibility.Collapsed };

        var bocadillo = new TextBlock { Text = "\uE8BD", FontFamily = new FontFamily("Segoe MDL2 Assets"), FontSize = 20 };
        var boton = Pulsador(bocadillo, 25, "#F2262629", "#F5F5F5", "Pedir algo al DJ");
        boton.Width = boton.Height = 50;
        boton.HorizontalAlignment = HorizontalAlignment.Right;
        boton.ToolTip = "Pedir algo al DJ";
        boton.Click += (s, e) => Abrir(panel.Visibility != Visibility.Visible);
        var cerrar = new MenuItem { Header = "Quitar este botón hasta que lo vuelva a abrir" };
        cerrar.Click += (s, e) => Application.Current.Shutdown();
        boton.ContextMenu = new ContextMenu { Items = { cerrar } };

        var raiz = new DockPanel();
        raiz.Children.Add(En(boton, Dock.Bottom));
        raiz.Children.Add(panel);
        Content = raiz;
        PreviewKeyDown += (s, e) => { if (e.Key == Key.Escape) Abrir(false); };

        SourceInitialized += (s, e) =>
        {
            yo = new WindowInteropHelper(this).Handle;
            SetWindowLong(yo, GWL_EXSTYLE, GetWindowLong(yo, GWL_EXSTYLE) | WS_EX_TOOLWINDOW); // fuera de Alt+Tab
        };
        Pintar(new Dictionary<string, object> { { "pedido", "" }, { "mensajes", new object[0] } });
        // shortcut: mirar 30 veces por segundo se nota un pelo al arrastrar Mochy; si molesta, SetWinEventHook
        var seguir = new DispatcherTimer(DispatcherPriority.Render) { Interval = TimeSpan.FromMilliseconds(33) };
        seguir.Tick += (s, e) => Seguir();
        seguir.Start();
        var preguntar = new DispatcherTimer { Interval = TimeSpan.FromSeconds(2) };
        preguntar.Tick += async (s, e) => { if (IsVisible && panel.IsVisible) await Hablar(null); };
        preguntar.Start();
    }

    // Mochy guarda aquí los módulos en cuanto se añaden, se apagan o se quitan
    void MirarModulo()
    {
        try
        {
            var cambiado = File.GetLastWriteTimeUtc(modulos);
            if (cambiado == leidos) return;
            var lista = File.Exists(modulos) ? new JavaScriptSerializer().Deserialize<List<Dictionary<string, object>>>(File.ReadAllText(modulos)) : new List<Dictionary<string, object>>();
            var dj = lista.FirstOrDefault(m => (string)m["id"] == "web.dj-claude" && (bool)m["enabled"]);
            charla = dj == null ? null : (string)dj["base"] + "/charla";
            leidos = cambiado;
        }
        catch (Exception) { } // a medio escribir: se vuelve a leer enseguida
    }

    async void Abrir(bool si)
    {
        panel.Visibility = si ? Visibility.Visible : Visibility.Collapsed;
        if (!si) return;
        Activate();
        texto.Focus();
        await Hablar(null);
    }

    // se pega encima de Mochy, por debajo de cualquier otra ventana que lo tape
    void Seguir()
    {
        if (DateTime.UtcNow - buscado > TimeSpan.FromSeconds(1))
        {
            buscado = DateTime.UtcNow;
            MirarModulo();
            if (charla != null && !IsWindowVisible(mochy))
            {
                mochy = IntPtr.Zero;
                foreach (var p in Process.GetProcessesByName("Mochy"))
                    using (p) if (p.MainWindowHandle != IntPtr.Zero) mochy = p.MainWindowHandle;
            }
        }
        Marco m;
        if (charla == null || !IsWindowVisible(mochy) || IsIconic(mochy) || !GetWindowRect(mochy, out m))
        {
            if (IsVisible) Hide();
            return;
        }
        if (!IsVisible) Show();
        var escala = PresentationSource.FromVisual(this).CompositionTarget.TransformToDevice.M11;
        panel.MaxHeight = Math.Max(160, (m.Aba - m.Arr) / escala - 150); // sin tapar la barra de arriba
        int x = m.Der - (int)((Width + MARGEN) * escala), y = m.Aba - (int)((Height + MARGEN) * escala);
        var delante = GetWindow(mochy, GW_HWNDPREV);
        Marco mio;
        GetWindowRect(yo, out mio);
        if (delante == yo && mio.Izq == x && mio.Arr == y) return;
        var tras = delante == IntPtr.Zero || (GetWindowLong(delante, GWL_EXSTYLE) & WS_EX_TOPMOST) != 0 ? IntPtr.Zero : delante;
        SetWindowPos(yo, tras, x, y, 0, 0, SWP_NOSIZE | SWP_NOACTIVATE | (delante == yo ? SWP_NOZORDER : 0));
    }

    // null solo pregunta; vacío quita el encargo
    async Task<bool> Hablar(string pedido)
    {
        try
        {
            using (var r = await (pedido == null ? red.GetAsync(charla) : red.PostAsync(charla, new StringContent(pedido))))
            {
                if (r.StatusCode == System.Net.HttpStatusCode.NotFound) // la clave cambia al volver a emparejar
                {
                    aviso.Text = "Este enlace ya no vale. Vuelve a añadir el módulo del DJ en Mochy.";
                    return false;
                }
                var cuerpo = await r.EnsureSuccessStatusCode().Content.ReadAsStringAsync();
                if (cuerpo != visto) Pintar(new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(cuerpo));
                visto = cuerpo;
            }
            aviso.Text = "";
            return true;
        }
        catch (Exception)
        {
            aviso.Text = "No llego al DJ. Vuelvo a intentarlo…";
            return false;
        }
    }

    void Pintar(Dictionary<string, object> datos)
    {
        var pedido = (string)datos["pedido"];
        tira.Visibility = pedido == "" ? Visibility.Collapsed : Visibility.Visible;
        encargo.Text = "Encargo: " + pedido;
        mensajes.Children.Clear();
        Decir("Dime qué te apetece: un estilo, un artista o un momento.", false);
        foreach (Dictionary<string, object> m in (System.Collections.IEnumerable)datos["mensajes"])
            Decir((string)m["texto"], (bool)m["yo"]);
        rollo.ScrollToEnd();
    }

    void Decir(string que, bool mio)
    {
        mensajes.Children.Add(new Border
        {
            CornerRadius = new CornerRadius(14),
            Background = Color(mio ? "#F5F5F5" : "#2F2F33"),
            Padding = new Thickness(12, 7, 12, 8),
            Margin = new Thickness(0, 0, 0, 8),
            MaxWidth = 262,
            HorizontalAlignment = mio ? HorizontalAlignment.Right : HorizontalAlignment.Left,
            Child = new TextBlock { Text = que, TextWrapping = TextWrapping.Wrap, Foreground = Color(mio ? "#111111" : "#F5F5F5") },
        });
    }

    [STAThread]
    static void Main()
    {
        bool primero;
        using (new Mutex(true, "dj-for-mochy-boton", out primero))
            if (primero) new Application { ShutdownMode = ShutdownMode.OnExplicitShutdown }.Run(new Boton());
    }
}
