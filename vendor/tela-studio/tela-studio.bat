@echo off
set "SELF=%~f0"
powershell -NoProfile -ExecutionPolicy Bypass -STA -WindowStyle Hidden -Command "try { $s=Get-Content -LiteralPath $env:SELF -Raw -Encoding UTF8; iex $s.Substring($s.LastIndexOf('#PS#')+4) } catch { Add-Type -AssemblyName PresentationFramework; [void][Windows.MessageBox]::Show($_.ToString(),'tela UI error') }"
exit /b
#PS#
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Windows.Forms

# โฟลเดอร์ที่วางไฟล์ .bat นี้ (ใช้เป็นที่สำรองเมื่อหาค่าของ tela ไม่เจอ)
$root = Split-Path -Parent $env:SELF
# อ่านค่าจากเครื่องโดยตรง เผื่อหน้าต่างนี้ถูกเปิดจากที่ที่ไม่มีค่าเหล่านี้
function Get-TelaEnv($name) {
  foreach ($scope in "Process", "User", "Machine") { $v = [Environment]::GetEnvironmentVariable($name, $scope); if ($v) { return $v } }
  return $null
}
$tela = if (Get-TelaEnv "TELA_INSTALL_DIR") { "$(Get-TelaEnv "TELA_INSTALL_DIR")\bin\tela.exe" }
        elseif (Test-Path -LiteralPath "$root\app\bin\tela.exe") { "$root\app\bin\tela.exe" }
        elseif (Get-Command tela.exe -ErrorAction SilentlyContinue) { (Get-Command tela.exe).Source }
        else { "$root\app\bin\tela.exe" }
# ถ้า tela อยู่ใน <install>\app\bin ให้ใช้ <install>\models และ <install>\output
$telaHome = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $tela))
$defaultOut = if (Get-TelaEnv "TELA_OUTPUT_DIR") { Get-TelaEnv "TELA_OUTPUT_DIR" } elseif (Test-Path -LiteralPath "$telaHome\output") { "$telaHome\output" } else { Join-Path $env:USERPROFILE "tela-output" }
$models = if (Get-TelaEnv "TELA_MODELS") { Get-TelaEnv "TELA_MODELS" } elseif (Test-Path -LiteralPath "$telaHome\models") { "$telaHome\models" } else { "$root\models" }
$settingsFile = Join-Path (Split-Path -Parent $env:SELF) "tela-ui-settings.json"
$env:NO_COLOR = "1"

# ---------- ธีม: สว่าง/มืด + สีเน้น (เปลี่ยนสีในข้อความ XAML ก่อนสร้างหน้าต่าง) ----------
$accents = [ordered]@{
  # name      = a1, a2, mid, glow, icon, iconLight, logFg, tintDark, tintLight
  "Red"    = "D2404C","A92436","C83A48","C0303E","D9646C","E0767D","C4A2A5","1A0F11","F7E9EA"
  "Orange" = "F08A3C","D2551F","E8743A","E0662E","F09A5C","F4AE78","C9AE98","1C130C","F8EEE6"
  "Gold"   = "E0AE3C","B8821E","D49E34","C8922C","E8C06A","EED08A","C8BC9C","1A160C","F6F0E2"
  "Green"  = "4CB85A","2E8A3C","43A852","3C9C4A","72C87E","90D49A","A8C4AC","0E170F","E8F3E9"
  "Teal"   = "1FB5A6","0F8078","1AA092","179488","4CC8BC","70D4CA","9EC4C0","0C1716","E6F3F2"
  "Blue"   = "3D8BF0","1F5FC8","3478E0","2C6CD8","6AA6F4","8AB8F6","A0B4C8","0D121C","E8EEF8"
  "Purple" = "8B6CF0","5F3FC8","7C5CE6","7050DA","A08CF4","B5A6F6","B0A8C8","120F1C","EEEBF8"
  "Pink"   = "E05A9A","B0306E","D44A8A","C8407E","E57AAE","EC96BF","C8A2B6","1A0F15","F7E9F0"
}
$lightMap = @{
  "0E0F13" = "E9ECF1"; "08090B" = "E1E5EC"; "E8EAEE" = "1D2230"; "F4F5F7" = "1D2230"
  "8A93A3" = "5D6676"; "B9C0CC" = "3E4656"; "5C6472" = "8A93A3"; "6B7383" = "7A8292"
  "181B22" = "F6F7F9"; "111318" = "EEF0F4"; "242833" = "FFFFFF"; "1C1F28" = "FBFBFD"
  "0C0D11" = "F3F5F8"; "2A2E38" = "D3D8E0"; "262A33" = "D8DCE3"; "262A32" = "D8DCE3"
  "272B35" = "D8DCE3"; "2C303B" = "D8DCE3"; "2C313C" = "D8DCE3"; "2E3340" = "D8DCE3"
  "3A404C" = "BCC3CE"; "2A2E39" = "E4E7ED"; "1D2027" = "ECEEF2"; "1A1D23" = "EEF0F4"
  "14161C" = "EEF0F4"; "07080A" = "F8F9FB"; "06070A" = "FBFBFC"
}
$uiTheme = "Dark"; $uiAccent = "Red"
try {
  if (Test-Path -LiteralPath $settingsFile) {
    $pre = Get-Content -LiteralPath $settingsFile -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($pre.uiTheme -eq "Light") { $uiTheme = "Light" }
    if ($pre.uiAccent -and $accents.Contains([string]$pre.uiAccent)) { $uiAccent = [string]$pre.uiAccent }
  }
} catch {}
$themeMap = @{}
$red = $accents["Red"]; $acc = $accents[$uiAccent]
for ($k = 0; $k -lt 8; $k++) { $themeMap[$red[$k]] = $acc[$k] }
if ($uiTheme -eq "Light") {
  foreach ($k in $lightMap.Keys) { $themeMap[$k] = $lightMap[$k] }
  $themeMap[$red[4]] = $acc[2]; $themeMap[$red[5]] = $acc[2]; $themeMap[$red[6]] = $acc[2]; $themeMap[$red[7]] = $acc[8]
}
function Convert-Theme([string]$text) {
  $t = [regex]::Replace($text, '#([0-9A-Fa-f]{2})?([0-9A-Fa-f]{6})\b', {
    param($m)
    $rgb = $m.Groups[2].Value.ToUpper()
    if ($themeMap.ContainsKey($rgb)) { return "#" + $m.Groups[1].Value + $themeMap[$rgb] }
    return $m.Value
  })
  if ($uiTheme -eq "Light") {
    $t = $t.Replace('Direction="270" Opacity="0.65"', 'Direction="270" Opacity="0.16"').Replace('Direction="270" Opacity="0.5"', 'Direction="270" Opacity="0.10"').Replace('#14FFFFFF', '#14000000')
  }
  return $t
}

$xamlText = @'
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        Title="tela" Width="1280" Height="820" MinWidth="1040" MinHeight="660"
        WindowStartupLocation="CenterScreen" Foreground="#E8EAEE"
        FontFamily="Segoe UI" FontSize="13" UseLayoutRounding="True">
  <Window.Background>
    <LinearGradientBrush StartPoint="0,0" EndPoint="0.45,1">
      <GradientStop Color="#1A0F11" Offset="0"/>
      <GradientStop Color="#0E0F13" Offset="0.32"/>
      <GradientStop Color="#08090B" Offset="1"/>
    </LinearGradientBrush>
  </Window.Background>
  <Window.Resources>
    <LinearGradientBrush x:Key="Accent" StartPoint="0,0" EndPoint="1,1">
      <GradientStop Color="#D2404C" Offset="0"/>
      <GradientStop Color="#A92436" Offset="1"/>
    </LinearGradientBrush>
    <LinearGradientBrush x:Key="PanelBg" StartPoint="0,0" EndPoint="0,1">
      <GradientStop Color="#181B22" Offset="0"/>
      <GradientStop Color="#111318" Offset="1"/>
    </LinearGradientBrush>
    <LinearGradientBrush x:Key="CardBg" StartPoint="0,0" EndPoint="0,1">
      <GradientStop Color="#242833" Offset="0"/>
      <GradientStop Color="#1C1F28" Offset="1"/>
    </LinearGradientBrush>
    <LinearGradientBrush x:Key="AiBorder" StartPoint="0,0" EndPoint="1,1">
      <GradientStop Color="#88C83A48" Offset="0"/>
      <GradientStop Color="#33A92436" Offset="0.45"/>
      <GradientStop Color="#14FFFFFF" Offset="1"/>
    </LinearGradientBrush>
    <DropShadowEffect x:Key="Glow" Color="#C0303E" BlurRadius="14" ShadowDepth="0" Opacity="0.35"/>
    <DropShadowEffect x:Key="Lift" Color="#000000" BlurRadius="28" ShadowDepth="8" Direction="270" Opacity="0.65"/>
    <DropShadowEffect x:Key="SoftLift" Color="#000000" BlurRadius="12" ShadowDepth="3" Direction="270" Opacity="0.5"/>
    <Style TargetType="TextBlock">
      <Setter Property="Foreground" Value="#E8EAEE"/>
    </Style>
    <Style x:Key="Label" TargetType="TextBlock">
      <Setter Property="Foreground" Value="#8A93A3"/>
      <Setter Property="FontSize" Value="12"/>
      <Setter Property="Margin" Value="0,16,0,6"/>
    </Style>

    <Style TargetType="TextBox">
      <Setter Property="Background" Value="#0C0D11"/>
      <Setter Property="Foreground" Value="#E8EAEE"/>
      <Setter Property="CaretBrush" Value="#E8EAEE"/>
      <Setter Property="SelectionBrush" Value="#C83A48"/>
      <Setter Property="BorderBrush" Value="#2A2E38"/>
      <Setter Property="Padding" Value="10,7"/>
      <Setter Property="Template">
        <Setter.Value>
          <ControlTemplate TargetType="TextBox">
            <Border x:Name="b" Background="{TemplateBinding Background}" BorderBrush="{TemplateBinding BorderBrush}" BorderThickness="1" CornerRadius="8">
              <ScrollViewer x:Name="PART_ContentHost" Margin="0"/>
            </Border>
            <ControlTemplate.Triggers>
              <Trigger Property="IsKeyboardFocused" Value="True"><Setter TargetName="b" Property="BorderBrush" Value="#C83A48"/></Trigger>
              <Trigger Property="IsReadOnly" Value="True"><Setter Property="Foreground" Value="#B9C0CC"/></Trigger>
            </ControlTemplate.Triggers>
          </ControlTemplate>
        </Setter.Value>
      </Setter>
    </Style>
    <Style TargetType="PasswordBox">
      <Setter Property="Background" Value="#0C0D11"/>
      <Setter Property="Foreground" Value="#E8EAEE"/>
      <Setter Property="CaretBrush" Value="#E8EAEE"/>
      <Setter Property="BorderBrush" Value="#2A2E38"/>
      <Setter Property="Padding" Value="10,7"/>
      <Setter Property="Template">
        <Setter.Value>
          <ControlTemplate TargetType="PasswordBox">
            <Border x:Name="b" Background="{TemplateBinding Background}" BorderBrush="{TemplateBinding BorderBrush}" BorderThickness="1" CornerRadius="8">
              <ScrollViewer x:Name="PART_ContentHost" Margin="0"/>
            </Border>
            <ControlTemplate.Triggers>
              <Trigger Property="IsKeyboardFocused" Value="True"><Setter TargetName="b" Property="BorderBrush" Value="#C83A48"/></Trigger>
            </ControlTemplate.Triggers>
          </ControlTemplate>
        </Setter.Value>
      </Setter>
    </Style>

    <Style TargetType="Button">
      <Setter Property="Background" Value="#2A2E39"/>
      <Setter Property="Foreground" Value="#E8EAEE"/>
      <Setter Property="Padding" Value="12,7"/>
      <Setter Property="Cursor" Value="Hand"/>
      <Setter Property="Template">
        <Setter.Value>
          <ControlTemplate TargetType="Button">
            <Border x:Name="b" Background="{TemplateBinding Background}" CornerRadius="8" Padding="{TemplateBinding Padding}">
              <ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/>
            </Border>
            <ControlTemplate.Triggers>
              <Trigger Property="IsMouseOver" Value="True"><Setter TargetName="b" Property="Opacity" Value="0.85"/></Trigger>
              <Trigger Property="IsPressed" Value="True"><Setter TargetName="b" Property="Opacity" Value="0.7"/></Trigger>
              <Trigger Property="IsEnabled" Value="False"><Setter TargetName="b" Property="Opacity" Value="0.35"/></Trigger>
            </ControlTemplate.Triggers>
          </ControlTemplate>
        </Setter.Value>
      </Setter>
    </Style>
    <Style x:Key="Primary" TargetType="Button" BasedOn="{StaticResource {x:Type Button}}">
      <Setter Property="Effect" Value="{StaticResource Glow}"/>
      <Setter Property="Background" Value="{StaticResource Accent}"/>
      <Setter Property="Foreground" Value="#FFFFFF"/>
      <Setter Property="FontWeight" Value="SemiBold"/>
    </Style>
    <Style x:Key="Ghost" TargetType="Button" BasedOn="{StaticResource {x:Type Button}}">
      <Setter Property="Background" Value="Transparent"/>
      <Setter Property="Foreground" Value="#8A93A3"/>
      <Setter Property="Padding" Value="8,6"/>
      <Style.Triggers>
        <Trigger Property="IsMouseOver" Value="True">
          <Setter Property="Background" Value="#1D2027"/>
          <Setter Property="Foreground" Value="#E8EAEE"/>
        </Trigger>
      </Style.Triggers>
    </Style>
    <Style x:Key="Icon" TargetType="Button" BasedOn="{StaticResource Ghost}">
      <Setter Property="FontFamily" Value="Segoe MDL2 Assets"/>
      <Setter Property="FontSize" Value="12"/>
      <Setter Property="Width" Value="32"/>
      <Setter Property="Height" Value="32"/>
      <Setter Property="Padding" Value="0"/>
    </Style>

    <Style TargetType="CheckBox">
      <Setter Property="Foreground" Value="#B9C0CC"/>
      <Setter Property="Cursor" Value="Hand"/>
      <Setter Property="Template">
        <Setter.Value>
          <ControlTemplate TargetType="CheckBox">
            <StackPanel Orientation="Horizontal" Background="Transparent">
              <Border x:Name="box" Width="16" Height="16" CornerRadius="4" BorderThickness="1" BorderBrush="#3A404C" Background="#1A1D23" VerticalAlignment="Center">
                <Path x:Name="tick" Data="M2.5,7.5 L6,11 L12.5,3.5" Stroke="White" StrokeThickness="2" Visibility="Collapsed"/>
              </Border>
              <ContentPresenter Margin="8,0,0,0" VerticalAlignment="Center"/>
            </StackPanel>
            <ControlTemplate.Triggers>
              <Trigger Property="IsChecked" Value="True">
                <Setter TargetName="box" Property="Background" Value="{StaticResource Accent}"/>
                <Setter TargetName="box" Property="BorderBrush" Value="#C83A48"/>
                <Setter TargetName="tick" Property="Visibility" Value="Visible"/>
              </Trigger>
              <Trigger Property="IsEnabled" Value="False"><Setter Property="Opacity" Value="0.4"/></Trigger>
            </ControlTemplate.Triggers>
          </ControlTemplate>
        </Setter.Value>
      </Setter>
    </Style>

    <Style TargetType="ComboBoxItem">
      <Setter Property="Foreground" Value="#E8EAEE"/>
      <Setter Property="Template">
        <Setter.Value>
          <ControlTemplate TargetType="ComboBoxItem">
            <Border x:Name="b" Background="Transparent" Padding="10,7" CornerRadius="6">
              <ContentPresenter/>
            </Border>
            <ControlTemplate.Triggers>
              <Trigger Property="IsHighlighted" Value="True"><Setter TargetName="b" Property="Background" Value="#2A2E38"/></Trigger>
            </ControlTemplate.Triggers>
          </ControlTemplate>
        </Setter.Value>
      </Setter>
    </Style>
    <Style TargetType="ComboBox">
      <Setter Property="Foreground" Value="#E8EAEE"/>
      <Setter Property="Height" Value="34"/>
      <Setter Property="Cursor" Value="Hand"/>
      <Setter Property="Template">
        <Setter.Value>
          <ControlTemplate TargetType="ComboBox">
            <Grid>
              <ToggleButton Focusable="False" ClickMode="Press"
                            IsChecked="{Binding IsDropDownOpen, Mode=TwoWay, RelativeSource={RelativeSource TemplatedParent}}">
                <ToggleButton.Template>
                  <ControlTemplate TargetType="ToggleButton">
                    <Border Background="#0C0D11" BorderBrush="#2A2E38" BorderThickness="1" CornerRadius="8">
                      <Path Data="M0,0 L4,4 L8,0" Stroke="#8A93A3" StrokeThickness="1.5" HorizontalAlignment="Right" VerticalAlignment="Center" Margin="0,0,12,0"/>
                    </Border>
                  </ControlTemplate>
                </ToggleButton.Template>
              </ToggleButton>
              <ContentPresenter Content="{TemplateBinding SelectionBoxItem}" IsHitTestVisible="False" Margin="10,0,28,0" VerticalAlignment="Center"/>
              <Popup IsOpen="{TemplateBinding IsDropDownOpen}" Placement="Bottom" AllowsTransparency="True" VerticalOffset="4">
                <Border Background="#1D2027" BorderBrush="#2E3340" BorderThickness="1" CornerRadius="8" Padding="4"
                        MinWidth="{Binding ActualWidth, RelativeSource={RelativeSource TemplatedParent}}" MaxHeight="300">
                  <ScrollViewer><ItemsPresenter/></ScrollViewer>
                </Border>
              </Popup>
            </Grid>
            <ControlTemplate.Triggers>
              <Trigger Property="IsEnabled" Value="False"><Setter Property="Opacity" Value="0.4"/></Trigger>
            </ControlTemplate.Triggers>
          </ControlTemplate>
        </Setter.Value>
      </Setter>
    </Style>

    <Style x:Key="Tabs" TargetType="ListBox">
      <Setter Property="Template">
        <Setter.Value>
          <ControlTemplate TargetType="ListBox">
            <Border x:Name="b" Background="#0C0D11" BorderBrush="#262A32" BorderThickness="1" CornerRadius="12" Padding="4">
              <ItemsPresenter/>
            </Border>
            <ControlTemplate.Triggers>
              <Trigger Property="IsEnabled" Value="False"><Setter TargetName="b" Property="Opacity" Value="0.5"/></Trigger>
            </ControlTemplate.Triggers>
          </ControlTemplate>
        </Setter.Value>
      </Setter>
      <Setter Property="ItemsPanel">
        <Setter.Value><ItemsPanelTemplate><StackPanel Orientation="Horizontal"/></ItemsPanelTemplate></Setter.Value>
      </Setter>
      <Setter Property="ItemContainerStyle">
        <Setter.Value>
          <Style TargetType="ListBoxItem">
            <Setter Property="Foreground" Value="#8A93A3"/>
            <Setter Property="Cursor" Value="Hand"/>
            <Setter Property="Template">
              <Setter.Value>
                <ControlTemplate TargetType="ListBoxItem">
                  <Border x:Name="b" Background="Transparent" CornerRadius="9" Padding="14,8" Margin="1,0">
                    <ContentPresenter/>
                  </Border>
                  <ControlTemplate.Triggers>
                    <Trigger Property="IsMouseOver" Value="True"><Setter Property="Foreground" Value="#E8EAEE"/></Trigger>
                    <Trigger Property="IsSelected" Value="True">
                      <Setter TargetName="b" Property="Background" Value="{StaticResource Accent}"/>
                      <Setter TargetName="b" Property="Effect" Value="{StaticResource Glow}"/>
                      <Setter Property="Foreground" Value="#FFFFFF"/>
                    </Trigger>
                  </ControlTemplate.Triggers>
                </ControlTemplate>
              </Setter.Value>
            </Setter>
          </Style>
        </Setter.Value>
      </Setter>
    </Style>

    <Style TargetType="ScrollBar">
      <Setter Property="Width" Value="8"/>
      <Setter Property="MinWidth" Value="8"/>
      <Setter Property="Template">
        <Setter.Value>
          <ControlTemplate TargetType="ScrollBar">
            <Track x:Name="PART_Track" IsDirectionReversed="True">
              <Track.Thumb>
                <Thumb>
                  <Thumb.Template>
                    <ControlTemplate TargetType="Thumb"><Border Background="#2C313C" CornerRadius="4" Margin="1"/></ControlTemplate>
                  </Thumb.Template>
                </Thumb>
              </Track.Thumb>
            </Track>
          </ControlTemplate>
        </Setter.Value>
      </Setter>
      <Style.Triggers>
        <Trigger Property="Orientation" Value="Horizontal">
          <Setter Property="Width" Value="Auto"/>
          <Setter Property="MinWidth" Value="0"/>
          <Setter Property="Height" Value="8"/>
          <Setter Property="MinHeight" Value="8"/>
          <Setter Property="Template">
            <Setter.Value>
              <ControlTemplate TargetType="ScrollBar">
                <Track x:Name="PART_Track">
                  <Track.Thumb>
                    <Thumb>
                      <Thumb.Template>
                        <ControlTemplate TargetType="Thumb"><Border Background="#2C313C" CornerRadius="4" Margin="1"/></ControlTemplate>
                      </Thumb.Template>
                    </Thumb>
                  </Track.Thumb>
                </Track>
              </ControlTemplate>
            </Setter.Value>
          </Setter>
        </Trigger>
      </Style.Triggers>
    </Style>

    <Style TargetType="ProgressBar">
      <Setter Property="Background" Value="#1D2027"/>
      <Setter Property="Foreground" Value="{StaticResource Accent}"/>
      <Setter Property="Template">
        <Setter.Value>
          <ControlTemplate TargetType="ProgressBar">
            <Grid>
              <Border x:Name="PART_Track" Background="{TemplateBinding Background}" CornerRadius="2"/>
              <Border x:Name="PART_Indicator" Background="{TemplateBinding Foreground}" CornerRadius="2" HorizontalAlignment="Left"/>
            </Grid>
          </ControlTemplate>
        </Setter.Value>
      </Setter>
    </Style>

    <Style x:Key="SliderFill" TargetType="RepeatButton">
      <Setter Property="Focusable" Value="False"/>
      <Setter Property="Template">
        <Setter.Value>
          <ControlTemplate TargetType="RepeatButton"><Border Background="{StaticResource Accent}" Height="4" CornerRadius="2"/></ControlTemplate>
        </Setter.Value>
      </Setter>
    </Style>
    <Style x:Key="SliderRest" TargetType="RepeatButton">
      <Setter Property="Focusable" Value="False"/>
      <Setter Property="Template">
        <Setter.Value>
          <ControlTemplate TargetType="RepeatButton"><Border Background="#2A2E38" Height="4" CornerRadius="2"/></ControlTemplate>
        </Setter.Value>
      </Setter>
    </Style>
    <Style TargetType="Slider">
      <Setter Property="Cursor" Value="Hand"/>
      <Setter Property="Template">
        <Setter.Value>
          <ControlTemplate TargetType="Slider">
            <Track x:Name="PART_Track" Height="16" VerticalAlignment="Center">
              <Track.DecreaseRepeatButton><RepeatButton Style="{StaticResource SliderFill}" Command="Slider.DecreaseLarge"/></Track.DecreaseRepeatButton>
              <Track.IncreaseRepeatButton><RepeatButton Style="{StaticResource SliderRest}" Command="Slider.IncreaseLarge"/></Track.IncreaseRepeatButton>
              <Track.Thumb>
                <Thumb Width="12" Height="12">
                  <Thumb.Template><ControlTemplate TargetType="Thumb"><Ellipse Fill="#E8EAEE"/></ControlTemplate></Thumb.Template>
                </Thumb>
              </Track.Thumb>
            </Track>
          </ControlTemplate>
        </Setter.Value>
      </Setter>
    </Style>
  </Window.Resources>

  <Grid Margin="20,14,20,20">
    <Grid.RowDefinitions>
      <RowDefinition Height="Auto"/>
      <RowDefinition Height="*"/>
    </Grid.RowDefinitions>

    <!-- Top bar: app name, modes, folder -->
    <DockPanel Margin="0,0,0,16">
      <StackPanel Orientation="Horizontal" VerticalAlignment="Center" Margin="2,0,22,0">
        <Border Width="34" Height="34" CornerRadius="10" Background="{StaticResource Accent}" Effect="{StaticResource Glow}">
          <TextBlock FontFamily="Segoe MDL2 Assets" Text="&#xE714;" Foreground="White" FontSize="16" HorizontalAlignment="Center" VerticalAlignment="Center"/>
        </Border>
        <StackPanel Margin="10,0,0,0" VerticalAlignment="Center">
          <TextBlock Text="tela" FontSize="18" FontWeight="Bold" Foreground="#F4F5F7"/>
          <TextBlock Text="studio" FontSize="10" Foreground="#D9646C" Margin="0,-3,0,0"/>
        </StackPanel>
      </StackPanel>
      <Button x:Name="settingsBtn" DockPanel.Dock="Right" Style="{StaticResource Ghost}" Content="⚙  Settings" VerticalAlignment="Center" Margin="4,0,0,0"/>
      <Button x:Name="openFolder" DockPanel.Dock="Right" Style="{StaticResource Ghost}" Content="📁  Open folder" VerticalAlignment="Center"/>
      <ListBox x:Name="mode" Style="{StaticResource Tabs}" HorizontalAlignment="Left"/>
    </DockPanel>

    <Grid Grid.Row="1">
      <Grid.ColumnDefinitions>
        <ColumnDefinition Width="450"/>
        <ColumnDefinition Width="22"/>
        <ColumnDefinition Width="*"/>
      </Grid.ColumnDefinitions>

      <!-- Left: create -->
      <Border Background="{StaticResource PanelBg}" BorderBrush="#262A33" BorderThickness="1" CornerRadius="16" Padding="14,14,4,14" Effect="{StaticResource Lift}">
      <DockPanel>
        <Grid DockPanel.Dock="Bottom" Margin="0,14,12,0">
          <Grid.ColumnDefinitions><ColumnDefinition/><ColumnDefinition Width="Auto"/></Grid.ColumnDefinitions>
          <Button x:Name="go" Style="{StaticResource Primary}" Content="✨  Create" Height="44" FontSize="15" FontWeight="SemiBold"/>
          <Button x:Name="cancel" Grid.Column="1" Content="✕  Cancel" Height="44" Margin="8,0,0,0" Padding="18,0" IsEnabled="False"/>
        </Grid>

        <ScrollViewer VerticalScrollBarVisibility="Auto">
          <StackPanel Margin="0,0,12,4">

            <!-- AI assistant -->
            <Border Background="{StaticResource CardBg}" BorderBrush="{StaticResource AiBorder}" BorderThickness="1" CornerRadius="14" Padding="14" Effect="{StaticResource SoftLift}">
              <StackPanel>
                <DockPanel>
                  <Button x:Name="aiSettingsBtn" DockPanel.Dock="Right" Style="{StaticResource Icon}" Content="&#xE713;" ToolTip="AI settings" Margin="0,-6,-6,-6"/>
                  <TextBlock x:Name="aiState" DockPanel.Dock="Right" Foreground="#8A93A3" FontSize="11" VerticalAlignment="Center" Margin="0,0,6,0"/>
                  <StackPanel Orientation="Horizontal" VerticalAlignment="Center">
                    <Border Width="28" Height="28" CornerRadius="9" Background="{StaticResource Accent}" Effect="{StaticResource Glow}">
                      <TextBlock FontFamily="Segoe MDL2 Assets" Text="&#xE945;" Foreground="White" FontSize="14" HorizontalAlignment="Center" VerticalAlignment="Center"/>
                    </Border>
                    <TextBlock Text="AI assistant" FontWeight="SemiBold" FontSize="14" Margin="10,0,0,0" VerticalAlignment="Center"/>
                  </StackPanel>
                </DockPanel>
                <Grid Margin="0,10,0,0">
                  <TextBox x:Name="aiIdea" Height="68" AcceptsReturn="True" TextWrapping="Wrap" VerticalScrollBarVisibility="Auto" ToolTip="Ctrl+Enter to send"/>
                  <TextBlock x:Name="aiIdeaHint" IsHitTestVisible="False" Foreground="#5C6472" Margin="11,8,10,0" TextWrapping="Wrap"
                             Text="Describe your idea (Thai is fine). For Image → Video or Ref → Video, just pick pictures and press Write."/>
                </Grid>
                <DockPanel Margin="0,10,0,0">
                  <Button x:Name="aiAsk" DockPanel.Dock="Right" Style="{StaticResource Primary}" Content="✨  Write"/>
                  <Button x:Name="aiUndo" DockPanel.Dock="Right" Style="{StaticResource Ghost}" Content="Undo" Margin="0,0,6,0" IsEnabled="False"/>
                  <CheckBox x:Name="aiAuto" Content="Create right after" VerticalAlignment="Center"/>
                </DockPanel>
                <TextBlock x:Name="aiNote" TextWrapping="Wrap" Foreground="#B9C0CC" FontSize="12" Margin="0,10,0,0" Visibility="Collapsed"/>

                <StackPanel x:Name="aiSetup" Visibility="Collapsed">
                  <Border Height="1" Background="#262A33" Margin="0,14,0,0"/>
                  <TextBlock Style="{StaticResource Label}"><Run FontFamily="Segoe MDL2 Assets" Foreground="#D9646C" Text="&#xE774;"/><Run Text="  Provider"/></TextBlock>
                  <ComboBox x:Name="aiProvider"/>
                  <TextBlock Style="{StaticResource Label}"><Run FontFamily="Segoe MDL2 Assets" Foreground="#D9646C" Text="&#xE71B;"/><Run Text="  API URL"/></TextBlock>
                  <TextBox x:Name="aiUrl"/>
                  <TextBlock Style="{StaticResource Label}"><Run FontFamily="Segoe MDL2 Assets" Foreground="#D9646C" Text="&#xE950;"/><Run Text="  Model"/></TextBlock>
                  <TextBox x:Name="aiModel"/>
                  <TextBlock x:Name="aiKeyLabel" Text="API key  ·  saved encrypted on this PC" Style="{StaticResource Label}"/>
                  <PasswordBox x:Name="aiKey"/>
                  <Button x:Name="aiTest" Content="Test connection" HorizontalAlignment="Left" Margin="0,12,0,0"/>
                </StackPanel>
              </StackPanel>
            </Border>

            <!-- Inputs (shown per mode) -->
            <StackPanel x:Name="imagePanel" AllowDrop="True" Background="Transparent" Margin="0,12,0,0">
              <Border Background="{StaticResource CardBg}" BorderBrush="#2C303B" BorderThickness="1" CornerRadius="10" Padding="6">
                <DockPanel>
                  <Border x:Name="imageBanner" DockPanel.Dock="Top" Visibility="Collapsed" CornerRadius="8" Background="#0C0D11" Margin="0,0,0,6" Padding="2"><Image x:Name="imageBannerImg" Stretch="Uniform"/></Border>
                  <Button x:Name="imageClear" DockPanel.Dock="Right" Style="{StaticResource Icon}" Content="&#xE711;" ToolTip="Clear" VerticalAlignment="Center"/>
                  <Button x:Name="imageBrowse" DockPanel.Dock="Right" Content="Choose" Margin="6,0,2,0" VerticalAlignment="Center"/>
                  <Border x:Name="imageBox" Width="40" Height="40" CornerRadius="8" Background="#0C0D11" BorderBrush="#40C83A48" BorderThickness="1" Margin="0,0,10,0" VerticalAlignment="Center">
                    <Grid>
                      <TextBlock x:Name="imageGlyph" FontFamily="Segoe MDL2 Assets" FontSize="16" Foreground="#D9646C" Text="&#xE8B9;" HorizontalAlignment="Center" VerticalAlignment="Center"/>
                      <Image x:Name="imageThumb" Stretch="UniformToFill"/>
                    </Grid>
                  </Border>
                  <StackPanel VerticalAlignment="Center">
                    <TextBlock x:Name="imageLabel" Text="Picture" FontSize="12" FontWeight="SemiBold"/>
                    <TextBlock x:Name="imageFile" FontSize="11" Foreground="#8A93A3" TextTrimming="CharacterEllipsis"/>
                  </StackPanel>
                </DockPanel>
              </Border>
              <TextBox x:Name="image" IsReadOnly="True" Visibility="Collapsed"/>
            </StackPanel>
            <StackPanel x:Name="lastPanel" AllowDrop="True" Background="Transparent" Margin="0,12,0,0">
              <Border Background="{StaticResource CardBg}" BorderBrush="#2C303B" BorderThickness="1" CornerRadius="10" Padding="6">
                <DockPanel>
                  <Border x:Name="lastBanner" DockPanel.Dock="Top" Visibility="Collapsed" CornerRadius="8" Background="#0C0D11" Margin="0,0,0,6" Padding="2"><Image x:Name="lastBannerImg" Stretch="Uniform"/></Border>
                  <Button x:Name="lastClear" DockPanel.Dock="Right" Style="{StaticResource Icon}" Content="&#xE711;" ToolTip="Clear" VerticalAlignment="Center"/>
                  <Button x:Name="lastBrowse" DockPanel.Dock="Right" Content="Choose" Margin="6,0,2,0" VerticalAlignment="Center"/>
                  <Border x:Name="lastBox" Width="40" Height="40" CornerRadius="8" Background="#0C0D11" BorderBrush="#40C83A48" BorderThickness="1" Margin="0,0,10,0" VerticalAlignment="Center">
                    <Grid>
                      <TextBlock x:Name="lastGlyph" FontFamily="Segoe MDL2 Assets" FontSize="16" Foreground="#D9646C" Text="&#xE8B9;" HorizontalAlignment="Center" VerticalAlignment="Center"/>
                      <Image x:Name="lastThumb" Stretch="UniformToFill"/>
                    </Grid>
                  </Border>
                  <StackPanel VerticalAlignment="Center">
                    <TextBlock x:Name="lastLabel" Text="Last frame  ·  optional" FontSize="12" FontWeight="SemiBold"/>
                    <TextBlock x:Name="lastFile" FontSize="11" Foreground="#8A93A3" TextTrimming="CharacterEllipsis"/>
                  </StackPanel>
                </DockPanel>
              </Border>
              <TextBox x:Name="last" IsReadOnly="True" Visibility="Collapsed"/>
            </StackPanel>
            <StackPanel x:Name="videoPanel" AllowDrop="True" Background="Transparent" Margin="0,12,0,0">
              <Border Background="{StaticResource CardBg}" BorderBrush="#2C303B" BorderThickness="1" CornerRadius="10" Padding="6">
                <DockPanel>
                  <Border x:Name="videoBanner" DockPanel.Dock="Top" Visibility="Collapsed" CornerRadius="8" Background="#0C0D11" Margin="0,0,0,6" Padding="2"><Image x:Name="videoBannerImg" Stretch="Uniform"/></Border>
                  <Button x:Name="videoClear" DockPanel.Dock="Right" Style="{StaticResource Icon}" Content="&#xE711;" ToolTip="Clear" VerticalAlignment="Center"/>
                  <Button x:Name="videoBrowse" DockPanel.Dock="Right" Content="Choose" Margin="6,0,2,0" VerticalAlignment="Center"/>
                  <Border x:Name="videoBox" Width="40" Height="40" CornerRadius="8" Background="#0C0D11" BorderBrush="#40C83A48" BorderThickness="1" Margin="0,0,10,0" VerticalAlignment="Center">
                    <Grid>
                      <TextBlock x:Name="videoGlyph" FontFamily="Segoe MDL2 Assets" FontSize="16" Foreground="#D9646C" Text="&#xE714;" HorizontalAlignment="Center" VerticalAlignment="Center"/>
                      <Image x:Name="videoThumb" Stretch="UniformToFill"/>
                    </Grid>
                  </Border>
                  <StackPanel VerticalAlignment="Center">
                    <TextBlock x:Name="videoLabel" Text="Source video" FontSize="12" FontWeight="SemiBold"/>
                    <TextBlock x:Name="videoFile" FontSize="11" Foreground="#8A93A3" TextTrimming="CharacterEllipsis"/>
                  </StackPanel>
                </DockPanel>
              </Border>
              <TextBox x:Name="video" IsReadOnly="True" Visibility="Collapsed"/>
            </StackPanel>
            <StackPanel x:Name="refBoard">
              <StackPanel x:Name="refGroups"/>
              <TextBlock x:Name="refHint" Foreground="#6B7383" FontSize="11" TextWrapping="Wrap" Margin="0,4,0,0"/>
            </StackPanel>

            <StackPanel x:Name="longPanel">
              <TextBlock Style="{StaticResource Label}"><Run FontFamily="Segoe MDL2 Assets" Foreground="#D9646C" Text="&#xE716;"/><Run Text="  Characters  ·  optional"/></TextBlock>
              <Grid>
                <TextBox x:Name="longChars" Height="64" AcceptsReturn="True" TextWrapping="Wrap" VerticalScrollBarVisibility="Auto"/>
                <TextBlock x:Name="longCharsHint" IsHitTestVisible="False" Foreground="#5C6472" Margin="11,8,10,0" TextWrapping="Wrap"
                           Text="One per line, e.g.  Mint: Thai woman, 25, long black hair, white blouse.  Then write {Mint} in any shot."/>
              </Grid>
              <DockPanel Margin="0,16,0,8">
                <TextBlock x:Name="longSummary" DockPanel.Dock="Right" Foreground="#8A93A3" FontSize="12" VerticalAlignment="Bottom"/>
                <TextBlock Text="Shots" Foreground="#8A93A3" FontSize="12" VerticalAlignment="Bottom"/>
              </DockPanel>
              <StackPanel x:Name="shotList"/>
              <DockPanel>
                <ComboBox x:Name="longQuality" DockPanel.Dock="Right" Width="150"/>
                <Button x:Name="shotAdd" Content="+  Add shot" HorizontalAlignment="Left"/>
              </DockPanel>
            </StackPanel>

            <StackPanel x:Name="promptPanel">
              <TextBlock Style="{StaticResource Label}"><Run FontFamily="Segoe MDL2 Assets" Foreground="#D9646C" Text="&#xE70F;"/><Run Text="  Prompt"/></TextBlock>
              <TextBox x:Name="prompt" Height="150" AcceptsReturn="True" TextWrapping="Wrap" VerticalScrollBarVisibility="Auto"/>
            </StackPanel>

            <Grid>
              <Grid.ColumnDefinitions><ColumnDefinition/><ColumnDefinition Width="10"/><ColumnDefinition/></Grid.ColumnDefinitions>
              <Grid.RowDefinitions><RowDefinition Height="Auto"/><RowDefinition Height="Auto"/></Grid.RowDefinitions>
              <StackPanel x:Name="sizePanel">
                <TextBlock Style="{StaticResource Label}"><Run FontFamily="Segoe MDL2 Assets" Foreground="#D9646C" Text="&#xE740;"/><Run Text="  Size"/></TextBlock>
                <ComboBox x:Name="size"/>
              </StackPanel>
              <StackPanel x:Name="lengthPanel" Grid.Column="2">
                <TextBlock Style="{StaticResource Label}"><Run FontFamily="Segoe MDL2 Assets" Foreground="#D9646C" Text="&#xE916;"/><Run Text="  Length"/></TextBlock>
                <ComboBox x:Name="length"/>
              </StackPanel>
              <StackPanel Grid.Row="1">
                <TextBlock Style="{StaticResource Label}"><Run FontFamily="Segoe MDL2 Assets" Foreground="#D9646C" Text="&#xE8B1;"/><Run Text="  Seed  ·  -1 = random"/></TextBlock>
                <TextBox x:Name="seed" Text="-1"/>
              </StackPanel>
              <StackPanel x:Name="countPanel" Grid.Row="1" Grid.Column="2">
                <TextBlock Style="{StaticResource Label}"><Run FontFamily="Segoe MDL2 Assets" Foreground="#D9646C" Text="&#xE8C4;"/><Run Text="  Count"/></TextBlock>
                <ComboBox x:Name="count"/>
              </StackPanel>
            </Grid>

            <Button x:Name="advBtn" Style="{StaticResource Ghost}" Content="Advanced  ▾" HorizontalAlignment="Left" Margin="-8,14,0,0"/>
            <StackPanel x:Name="advPanel" Visibility="Collapsed">
              <StackPanel x:Name="speedPanel">
                <TextBlock Style="{StaticResource Label}"><Run FontFamily="Segoe MDL2 Assets" Foreground="#D9646C" Text="&#xE945;"/><Run Text="  Speed LoRA"/></TextBlock>
                <ComboBox x:Name="speedLora"/>
                <TextBlock x:Name="speedNote" FontSize="11" Foreground="#8A93A3" TextWrapping="Wrap" Margin="2,5,0,0"/>
                <TextBlock Style="{StaticResource Label}"><Run FontFamily="Segoe MDL2 Assets" Foreground="#D9646C" Text="&#xE90F;"/><Run Text="  Speed patches"/></TextBlock>
                <WrapPanel Margin="0,2,0,0">
                  <CheckBox x:Name="spark" Content="Spark attention" IsChecked="True" Margin="0,4,18,4" ToolTip="Sparse attention: skips weak links between frames. Faster, slight loss of fine detail."/>
                  <CheckBox x:Name="stepCache" Content="Step cache" IsChecked="True" Margin="0,4,18,4" ToolTip="TeaCache: reuses steps that barely change. Only used with 12+ steps and not for joined Long Video shots."/>
                  <CheckBox x:Name="fp8" Content="FP8 attention" IsChecked="False" Margin="0,4,18,4" ToolTip="Runs attention in FP8 (like SageAttention). Faster on RTX 40 cards."/>
                  <CheckBox x:Name="refCache" Content="Ref cache" IsChecked="False" Margin="0,4,18,4" ToolTip="Reuses reference-picture work between steps. Only for modes with pictures."/>
                </WrapPanel>
              </StackPanel>
              <Grid>
                <Grid.ColumnDefinitions><ColumnDefinition/><ColumnDefinition Width="10"/><ColumnDefinition/></Grid.ColumnDefinitions>
                <Grid.RowDefinitions><RowDefinition Height="Auto"/><RowDefinition Height="Auto"/><RowDefinition Height="Auto"/></Grid.RowDefinitions>
                <StackPanel>
                  <TextBlock Style="{StaticResource Label}"><Run FontFamily="Segoe MDL2 Assets" Foreground="#D9646C" Text="&#xE9D2;"/><Run Text="  Steps  ·  empty = auto"/></TextBlock>
                  <TextBox x:Name="steps"/>
                </StackPanel>
                <StackPanel Grid.Column="2">
                  <TextBlock Style="{StaticResource Label}"><Run FontFamily="Segoe MDL2 Assets" Foreground="#D9646C" Text="&#xE9E9;"/><Run Text="  CFG  ·  empty = auto"/></TextBlock>
                  <TextBox x:Name="cfg"/>
                </StackPanel>
                <StackPanel Grid.Row="1">
                  <TextBlock Style="{StaticResource Label}"><Run FontFamily="Segoe MDL2 Assets" Foreground="#D9646C" Text="&#xE767;"/><Run Text="  Audio"/></TextBlock>
                  <ComboBox x:Name="audio"/>
                </StackPanel>
                <StackPanel Grid.Row="1" Grid.Column="2">
                  <TextBlock Style="{StaticResource Label}"><Run FontFamily="Segoe MDL2 Assets" Foreground="#D9646C" Text="&#xE8A5;"/><Run Text="  Video file"/></TextBlock>
                  <ComboBox x:Name="crf"/>
                </StackPanel>
                <StackPanel Grid.Row="2">
                  <TextBlock Style="{StaticResource Label}"><Run FontFamily="Segoe MDL2 Assets" Foreground="#D9646C" Text="&#xE950;"/><Run Text="  VRAM limit"/></TextBlock>
                  <ComboBox x:Name="vram"/>
                </StackPanel>
                <StackPanel Grid.Row="2" Grid.Column="2">
                  <TextBlock Style="{StaticResource Label}"><Run FontFamily="Segoe MDL2 Assets" Foreground="#D9646C" Text="&#xE945;"/><Run Text="  GPU power %"/></TextBlock>
                  <ComboBox x:Name="gpu"/>
                </StackPanel>
              </Grid>
              <TextBlock Style="{StaticResource Label}"><Run FontFamily="Segoe MDL2 Assets" Foreground="#D9646C" Text="&#xE711;"/><Run Text="  Negative prompt  ·  used when CFG &gt; 1"/></TextBlock>
              <TextBox x:Name="negative"/>
              <TextBlock Style="{StaticResource Label}"><Run FontFamily="Segoe MDL2 Assets" Foreground="#D9646C" Text="&#xE7B8;"/><Run Text="  Checkpoint"/></TextBlock>
              <ComboBox x:Name="ckpt" ToolTip="Auto picks the right model for each tab, INT8 when it is installed"/>
              <TextBlock Style="{StaticResource Label}"><Run FontFamily="Segoe MDL2 Assets" Foreground="#D9646C" Text="&#xE8F1;"/><Run Text="  LoRA"/></TextBlock>
              <DockPanel>
                <TextBox x:Name="loraStrength" DockPanel.Dock="Right" Width="56" Margin="6,0,0,0" Text="1.0" ToolTip="Strength"/>
                <Button x:Name="loraClear" DockPanel.Dock="Right" Style="{StaticResource Icon}" Content="&#xE711;" ToolTip="Clear" Margin="4,0,0,0"/>
                <Button x:Name="loraBrowse" DockPanel.Dock="Right" Content="Browse" Margin="6,0,0,0"/>
                <TextBox x:Name="lora" IsReadOnly="True" Visibility="Collapsed"/>
                <ComboBox x:Name="loraPick"/>
              </DockPanel>
              <TextBlock Style="{StaticResource Label}"><Run FontFamily="Segoe MDL2 Assets" Foreground="#D9646C" Text="&#xE8B7;"/><Run Text="  Output folder"/></TextBlock>
              <DockPanel>
                <Button x:Name="outBrowse" DockPanel.Dock="Right" Content="Browse" Margin="6,0,0,0"/>
                <TextBox x:Name="outDir"/>
              </DockPanel>
              <TextBlock Style="{StaticResource Label}"><Run FontFamily="Segoe MDL2 Assets" Foreground="#D9646C" Text="&#xE756;"/><Run Text="  Extra arguments"/></TextBlock>
              <TextBox x:Name="extra"/>
            </StackPanel>
          </StackPanel>
        </ScrollViewer>
      </DockPanel>
      </Border>

      <!-- Right: preview -->
      <Grid Grid.Column="2">
        <Grid.RowDefinitions>
          <RowDefinition Height="*"/>
          <RowDefinition Height="Auto"/>
          <RowDefinition Height="Auto"/>
        </Grid.RowDefinitions>
        <Border Background="#07080A" BorderBrush="#272B35" BorderThickness="1" CornerRadius="16" Padding="12" Effect="{StaticResource Lift}">
          <DockPanel>
            <DockPanel x:Name="controls" DockPanel.Dock="Bottom" Margin="2,12,2,0" Visibility="Collapsed">
              <Button x:Name="playPause" Style="{StaticResource Icon}" Content="&#xE769;" ToolTip="Play / pause"/>
              <Button x:Name="stop" Style="{StaticResource Icon}" Content="&#xE71A;" ToolTip="Stop"/>
              <CheckBox x:Name="loop" DockPanel.Dock="Right" Content="Loop" IsChecked="True" Margin="12,0,0,0" VerticalAlignment="Center"/>
              <Slider x:Name="volume" DockPanel.Dock="Right" Width="70" Minimum="0" Maximum="1" Value="0.8" IsMoveToPointEnabled="True" VerticalAlignment="Center" ToolTip="Volume"/>
              <Button x:Name="mute" DockPanel.Dock="Right" Style="{StaticResource Icon}" Content="&#xE767;" ToolTip="Mute" Margin="8,0,2,0"/>
              <TextBlock x:Name="time" DockPanel.Dock="Right" Text="0:00 / 0:00" Foreground="#8A93A3" FontSize="12" Margin="12,0,0,0" VerticalAlignment="Center"/>
              <Slider x:Name="seek" Minimum="0" Maximum="1" IsMoveToPointEnabled="True" Margin="8,0" VerticalAlignment="Center"/>
            </DockPanel>
            <Grid>
              <StackPanel x:Name="placeholder" HorizontalAlignment="Center" VerticalAlignment="Center">
                <Border Width="80" Height="80" CornerRadius="40" Background="#14161C" BorderBrush="#40C83A48" BorderThickness="1" HorizontalAlignment="Center">
                  <TextBlock FontFamily="Segoe MDL2 Assets" Text="&#xE8B2;" FontSize="30" Foreground="#D9646C" HorizontalAlignment="Center" VerticalAlignment="Center"/>
                </Border>
                <TextBlock Text="Your result will appear here" Foreground="#6B7383" Margin="0,14,0,0" HorizontalAlignment="Center"/>
              </StackPanel>
              <Image x:Name="picture" Stretch="Uniform"/>
              <MediaElement x:Name="player" LoadedBehavior="Manual" UnloadedBehavior="Stop" ScrubbingEnabled="True" Stretch="Uniform"/>
            </Grid>
          </DockPanel>
        </Border>
        <DockPanel Grid.Row="1" Margin="2,14,0,0">
          <Button x:Name="logBtn" DockPanel.Dock="Right" Style="{StaticResource Ghost}" Content="📜  Log" VerticalAlignment="Center"/>
          <Button x:Name="openFile" DockPanel.Dock="Right" Content="▶  Open file" Margin="0,0,6,0" IsEnabled="False" VerticalAlignment="Center"/>
          <StackPanel VerticalAlignment="Center" Margin="0,0,16,0">
            <TextBlock x:Name="status" Text="Ready" Foreground="#8A93A3" TextTrimming="CharacterEllipsis"/>
            <ProgressBar x:Name="bar" Height="4" Margin="0,8,0,0" Minimum="0" Maximum="100"/>
          </StackPanel>
        </DockPanel>
        <TextBox x:Name="log" Grid.Row="2" Height="140" Margin="0,12,0,0" IsReadOnly="True" FontFamily="Consolas" FontSize="11"
                 TextWrapping="Wrap" VerticalScrollBarVisibility="Auto" Background="#06070A" Foreground="#C4A2A5" Visibility="Collapsed"/>
      </Grid>
    </Grid>

    <!-- Settings -->
    <Grid x:Name="settingsOverlay" Grid.RowSpan="3" Margin="-20,-14,-20,-20" Visibility="Collapsed" Background="#99000000">
      <Border Width="440" HorizontalAlignment="Center" VerticalAlignment="Center" Background="{StaticResource PanelBg}" BorderBrush="#2A2E38" BorderThickness="1" CornerRadius="16" Padding="22" Effect="{StaticResource Lift}">
        <StackPanel>
          <DockPanel>
            <Button x:Name="settingsClose" DockPanel.Dock="Right" Style="{StaticResource Icon}" Content="&#xE711;" ToolTip="Close"/>
            <TextBlock Text="⚙  Settings" FontSize="18" FontWeight="SemiBold" VerticalAlignment="Center"/>
          </DockPanel>
          <TextBlock Text="INTERFACE" FontSize="11" FontWeight="SemiBold" Foreground="#D9646C" Margin="0,18,0,0"/>
          <Border Height="1" Background="#2A2E38" Margin="0,6,0,4"/>
          <TextBlock Style="{StaticResource Label}"><Run FontFamily="Segoe MDL2 Assets" Foreground="#D9646C" Text="&#xE793;"/><Run Text="  Theme"/></TextBlock>
          <ComboBox x:Name="themeBox"/>
          <TextBlock Style="{StaticResource Label}"><Run FontFamily="Segoe MDL2 Assets" Foreground="#D9646C" Text="&#xE790;"/><Run Text="  Tab colour"/></TextBlock>
          <WrapPanel x:Name="accentList" Margin="0,4,0,0"/>
          <TextBlock x:Name="accentName" FontSize="11" Foreground="#8A93A3" Margin="2,4,0,0"/>
          <TextBlock Style="{StaticResource Label}"><Run FontFamily="Segoe MDL2 Assets" Foreground="#D9646C" Text="&#xE91B;"/><Run Text="  Thumbnail size  ·  changes right away"/></TextBlock>
          <ComboBox x:Name="thumbBox"/>
          <TextBlock Style="{StaticResource Label}"><Run FontFamily="Segoe MDL2 Assets" Foreground="#D9646C" Text="&#xE8B9;"/><Run Text="  Thumbnail style  ·  changes right away"/></TextBlock>
          <ComboBox x:Name="thumbStyleBox"/>
          <TextBlock Text="The window reopens to apply the new look." FontSize="11" Foreground="#8A93A3" TextWrapping="Wrap" Margin="2,18,0,0"/>
          <Grid Margin="0,10,0,0">
            <Grid.ColumnDefinitions><ColumnDefinition/><ColumnDefinition Width="Auto"/></Grid.ColumnDefinitions>
            <Button x:Name="settingsApply" Style="{StaticResource Primary}" Content="✨  Apply" Height="40"/>
            <Button x:Name="settingsCancel" Grid.Column="1" Content="Cancel" Height="40" Padding="18,0" Margin="8,0,0,0"/>
          </Grid>
        </StackPanel>
      </Border>
    </Grid>
  </Grid>
</Window>
'@

$window = [Windows.Markup.XamlReader]::Parse((Convert-Theme $xamlText))
$ui = @{}
foreach ($n in "imageBanner","imageBannerImg","lastBanner","lastBannerImg","videoBanner","videoBannerImg","thumbStyleBox","imageBox","imageGlyph","imageThumb","imageFile","lastBox","lastGlyph","lastThumb","lastFile","lastLabel","videoBox","videoGlyph","videoThumb","videoFile","videoLabel","videoClear","thumbBox","settingsBtn","settingsOverlay","settingsClose","themeBox","accentList","accentName","settingsApply","settingsCancel","speedPanel","speedLora","speedNote","spark","stepCache","fp8","refCache","mode","imagePanel","imageLabel","image","imageBrowse","imageClear","lastPanel","last","lastBrowse","lastClear","videoPanel","video","videoBrowse","prompt","sizePanel","size","lengthPanel","length","seed","count","steps","cfg","negative","ckpt","loraPick","audio","crf","lora","loraBrowse","loraClear","loraStrength","vram","gpu","outDir","outBrowse","extra","go","cancel","placeholder","picture","player","openFolder","openFile","status","bar","log","controls","playPause","stop","loop","volume","mute","time","seek","aiState","aiIdea","aiAuto","aiUndo","aiAsk","aiNote","aiSetup","aiProvider","aiUrl","aiModel","aiKeyLabel","aiKey","aiTest","aiSettingsBtn","aiIdeaHint","advBtn","advPanel","logBtn","longPanel","longChars","longCharsHint","longSummary","shotList","longQuality","shotAdd","promptPanel","countPanel","refBoard","refGroups","refHint") {
  $ui[$n] = $window.FindName($n)
}

function Set-Items($name, $items, $index) {
  foreach ($i in $items) { [void]$ui[$name].Items.Add($i) }
  $ui[$name].SelectedIndex = $index
}
Set-Items "mode" @("🖼  Image", "✍  Text → Video", "🎞  Image → Video", "🎭  Swap", "🧩  Ref → Video", "🎬  Long Video") 0
Set-Items "longQuality" @("Sharp  ·  slower", "Draft  ·  faster") 0
Set-Items "speedLora" @("Auto", "Off  ·  full steps", "Pika Flex  ·  6 steps", "AnyFlow2  ·  4 steps") 0

Set-Items "size" @("736x1024", "1024x736", "1024x1024", "736x1312", "1312x736", "1280x704") 0
Set-Items "length" @("3 sec", "5 sec", "9 sec", "10 sec") 0
Set-Items "count" @("1", "2", "4", "8") 0
Set-Items "audio" @("Auto", "Generate", "None") 0
Set-Items "crf" @("High quality", "Best (large file)", "Small file") 0
Set-Items "vram" @("auto", "6gb", "8gb", "12gb", "16gb") 0
Set-Items "gpu" @("100", "80", "60") 0
$ui.outDir.Text = $defaultOut

$swapText = @"
subject_definitions:
<Subject 1>: The person from <Picture 1>, keeping the exact face, hair and skin tone.

summary:
[video editing] Replace the person in <Video 1> with <Subject 1>.

retention_analysis:
<Subject 1>: face and identity fully_preserved from <Picture 1>. Motion, camera, background and lighting preserved from <Video 1>.

detailed_description:
[Shot 1] <Subject 1> performs the same movements as the person in <Video 1>, in the same place with the same camera and lighting.

overall_soundscape: Same as <Video 1>.

non_diegetic_music: N/A
"@

$refText = @"
subject_definitions:
<Subject 1>: The person from <Picture 1>, keeping the exact face, hair and skin tone.

summary:
[reference generation] <Subject 1> walks through a night market in Bangkok, filmed on a handheld phone.

retention_analysis:
<Subject 1>: face and identity fully_preserved from <Picture 1>.

detailed_description:
[Shot 1] Live-action, vertical handheld phone video. <Subject 1> walks slowly past food stalls under warm lights, looks at the camera and smiles.

overall_soundscape: Busy market chatter, sizzling pans, distant traffic.

non_diegetic_music: N/A
"@

# แต่ละโหมดจำคำบรรยายของตัวเอง
$script:prompts = @("Candid phone photo of a street food stall in Bangkok at night", "Candid phone video of a street food stall in Bangkok at night", "The scene comes to life with gentle natural motion", $swapText, $refText, "")
$script:lastMode = 0

function Update-Mode {
  $m = $ui.mode.SelectedIndex
  $show = { param($c, $v) $c.Visibility = if ($v) { "Visible" } else { "Collapsed" } }
  & $show $ui.imagePanel ($m -ne 1 -and $m -ne 4 -and $m -ne 5)
  & $show $ui.longPanel ($m -eq 5)
  & $show $ui.promptPanel ($m -ne 5)
  & $show $ui.countPanel ($m -ne 5)
  & $show $ui.refBoard ($m -eq 4 -or $m -eq 5)
  if ($script:refGroups) { Update-RefBoard }
  & $show $ui.lastPanel ($m -eq 2)
  & $show $ui.videoPanel ($m -eq 3)
  & $show $ui.sizePanel ($m -ne 3)
  & $show $ui.lengthPanel ($m -eq 1 -or $m -eq 2 -or $m -eq 4)
  & $show $ui.speedPanel ($m -ne 0)
  if (Get-Command Update-SpeedNote -ErrorAction SilentlyContinue) { Update-SpeedNote }
  $ui.imageLabel.Text = @("Face reference  ·  optional", "Picture", "First frame", "New character", "Picture", "Picture")[$m]
}

$ui.mode.Add_SelectionChanged({
  if ($ui.mode.SelectedIndex -lt 0) { $ui.mode.SelectedIndex = $script:lastMode; return }
  if ($ui.mode.SelectedIndex -eq $script:lastMode) { return }
  $script:prompts[$script:lastMode] = $ui.prompt.Text
  $script:lastMode = $ui.mode.SelectedIndex
  $ui.prompt.Text = $script:prompts[$script:lastMode]
  Update-Mode
})
$ui.prompt.Text = $script:prompts[0]
Update-Mode

# จำค่าที่ตั้งไว้
$textKeys = "seed","steps","cfg","negative","lora","loraStrength","outDir","extra"
$comboKeys = "size","length","count","audio","crf","vram","gpu"
function Save-Settings {
  $data = @{ thumbStyle = $script:thumbStyle; thumbSize = $script:thumbSize; uiTheme = $uiTheme; uiAccent = $uiAccent; ckpt = [string]$ui.ckpt.SelectedItem; speedLora = $ui.speedLora.SelectedIndex; spark = [bool]$ui.spark.IsChecked; stepCache = [bool]$ui.stepCache.IsChecked; fp8 = [bool]$ui.fp8.IsChecked; refCache = [bool]$ui.refCache.IsChecked }
  foreach ($k in $textKeys) { $data[$k] = $ui[$k].Text }
  foreach ($k in $comboKeys) { $data[$k] = $ui[$k].SelectedIndex }
  if ($script:shotCards) {
    $data.longChars = $ui.longChars.Text
    $data.longShots = @(Get-LongShots)
    $data.longQuality = $ui.longQuality.SelectedIndex
    $data.refSlots = @(Get-RefSlots)
  }
  if ($script:aiIdx -ge 0) {
    Save-AiFields
    $data.aiProvider = $ui.aiProvider.SelectedIndex
    $data.aiAuto = [bool]$ui.aiAuto.IsChecked
    $data.aiCfg = $script:aiCfg
  }
  try { $data | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $settingsFile -Encoding UTF8 } catch {}
}
$script:aiIdx = -1
$script:savedData = $null
if (Test-Path -LiteralPath $settingsFile) {
  try {
    $data = Get-Content -LiteralPath $settingsFile -Raw -Encoding UTF8 | ConvertFrom-Json
    foreach ($k in $textKeys) { if ($null -ne $data.$k) { $ui[$k].Text = $data.$k } }
    foreach ($k in $comboKeys) { if ($null -ne $data.$k) { $ui[$k].SelectedIndex = $data.$k } }
    if ($null -ne $data.speedLora) {
      $ui.speedLora.SelectedIndex = [int]$data.speedLora
      foreach ($k in "spark", "stepCache", "fp8", "refCache") { if ($null -ne $data.$k) { $ui[$k].IsChecked = [bool]$data.$k } }
    } elseif ($null -ne $data.fast) { $ui.spark.IsChecked = [bool]$data.fast; $ui.stepCache.IsChecked = [bool]$data.fast }
    $script:savedData = $data
  } catch {}
}

function Show-Message($text) { [void][Windows.MessageBox]::Show($text, "tela studio") }

function Select-File($filter, $box) {
  $d = New-Object Microsoft.Win32.OpenFileDialog
  $d.Filter = $filter
  if ($d.ShowDialog()) { $box.Text = $d.FileName }
}
$ui.imageBrowse.Add_Click({ Select-File "Pictures|*.png;*.jpg;*.jpeg;*.webp" $ui.image })
$ui.lastBrowse.Add_Click({ Select-File "Pictures|*.png;*.jpg;*.jpeg;*.webp" $ui.last })
$ui.videoBrowse.Add_Click({ Select-File "Videos|*.mp4;*.mov;*.mkv;*.webm" $ui.video })
$ui.loraBrowse.Add_Click({ Select-File "LoRA|*.safetensors" $ui.lora })

# ---------- ลากวางไฟล์ + ภาพตัวอย่าง ----------
$thumbSizes = [ordered]@{ "Small" = @(40, 80); "Medium" = @(72, 150); "Large" = @(112, 240) }
$script:thumbSize = "Medium"
if ($script:savedData -and $script:savedData.thumbSize -and $thumbSizes.Contains([string]$script:savedData.thumbSize)) { $script:thumbSize = [string]$script:savedData.thumbSize }
function Get-FileKind($path) {
  switch -regex ([IO.Path]::GetExtension([string]$path).ToLower()) {
    '^\.(png|jpe?g|webp|bmp)$' { return "picture" }
    '^\.(mp4|mov|mkv|webm|avi)$' { return "video" }
    '^\.(wav|mp3|flac|ogg|m4a)$' { return "audio" }
  }
  return "other"
}
function Get-VideoFrame($path) {
  $ff = (Get-Command ffmpeg -ErrorAction SilentlyContinue).Source
  if (-not $ff) { return $null }
  $dir = Join-Path $env:TEMP "tela-ui-thumbs"
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  $it = Get-Item -LiteralPath $path
  $key = [BitConverter]::ToString([Security.Cryptography.MD5]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes("$($it.FullName)|$($it.Length)|$($it.LastWriteTimeUtc.Ticks)"))).Replace("-", "")
  $out = Join-Path $dir "$key.jpg"
  if (-not (Test-Path -LiteralPath $out)) {
    $p = Start-Process -FilePath $ff -ArgumentList "-loglevel error -y -ss 0.3 -i `"$path`" -frames:v 1 -vf scale=480:-2 `"$out`"" -WindowStyle Hidden -PassThru
    if (-not $p.WaitForExit(8000)) { try { $p.Kill() } catch {} }
  }
  if (Test-Path -LiteralPath $out) { return $out } else { return $null }
}
function Update-Preview($n) {
  $path = $ui[$n].Text
  $ui["$($n)Thumb"].Source = $null
  $src = $null
  if ($path -and (Test-Path -LiteralPath $path)) {
    $src = if ($n -eq "video") { Get-VideoFrame $path } else { $path }
  }
  if ($src) {
    try {
      $b = New-Object Windows.Media.Imaging.BitmapImage
      $b.BeginInit(); $b.CacheOption = "OnLoad"; $b.DecodePixelWidth = 240; $b.UriSource = New-Object Uri($src); $b.EndInit()
      $ui["$($n)Thumb"].Source = $b
    } catch {}
  }
  Update-CardLook $ui["$($n)Box"] $ui["$($n)Thumb"] $ui["$($n)Glyph"] $ui["$($n)Banner"] $ui["$($n)BannerImg"]
  $ui["$($n)File"].Text = if ($path) { Split-Path -Leaf $path } else { "Empty  ·  drop a file here or press Choose" }
  if ($ui["$($n)Clear"]) { $ui["$($n)Clear"].Visibility = if ($path) { "Visible" } else { "Hidden" } }
}

# แบบการแสดงภาพตัวอย่าง: Natural = กรอบตามสัดส่วนภาพ, Banner = ภาพใหญ่เต็มการ์ด, Fit = ภาพเต็มในกรอบสี่เหลี่ยม, Crop = ตัดให้เต็มกรอบ
$thumbStyles = [ordered]@{ "Banner" = "Big preview"; "Natural" = "Natural shape"; "Fit" = "Fit in square"; "Crop" = "Crop to square" }
$script:thumbStyle = "Banner"
if ($script:savedData -and $script:savedData.thumbStyle -and $thumbStyles.Contains([string]$script:savedData.thumbStyle)) { $script:thumbStyle = [string]$script:savedData.thumbStyle }
function Update-CardLook($box, $thumb, $glyph, $banner, $bannerImg) {
  $px = $thumbSizes[$script:thumbSize][0]
  $has = [bool]$thumb.Source
  $glyph.FontSize = [Math]::Max(16, [int]($px / 3))
  $glyph.Visibility = if ($has) { "Collapsed" } else { "Visible" }
  $banner.Visibility = "Collapsed"; $bannerImg.Source = $null
  $box.Visibility = "Visible"; $box.Width = $px; $box.Height = $px
  switch ($script:thumbStyle) {
    "Crop" { $thumb.Stretch = "UniformToFill" }
    "Fit"  { $thumb.Stretch = "Uniform" }
    "Natural" {
      $thumb.Stretch = "Uniform"
      if ($has -and $thumb.Source.PixelHeight -gt 0) {
        $ratio = $thumb.Source.PixelWidth / [double]$thumb.Source.PixelHeight
        $box.Width = [Math]::Round([Math]::Min($px * 2, [Math]::Max($px * 0.5, $px * $ratio))) + 2
      }
    }
    "Banner" {
      $thumb.Stretch = "Uniform"
      if ($has) { $box.Visibility = "Collapsed"; $banner.Visibility = "Visible"; $bannerImg.Source = $thumb.Source; $bannerImg.MaxHeight = $px * 3 }
    }
  }
}
function Set-SlotBoxSize($row) { Update-CardLook $row.box $row.thumb $row.glyph $row.banner $row.bannerImg }
function Update-ThumbSizes {
  $h = $thumbSizes[$script:thumbSize][1]
  $px = $thumbSizes[$script:thumbSize][0]
  foreach ($n in "image", "last", "video") { Update-CardLook $ui["$($n)Box"] $ui["$($n)Thumb"] $ui["$($n)Glyph"] $ui["$($n)Banner"] $ui["$($n)BannerImg"] }
  if ($script:refGroups) { foreach ($g in $script:refGroups.Values) { foreach ($r in $g.rows) { Set-SlotBoxSize $r } } }
}
foreach ($n in "image", "last", "video") {
  $ui[$n].Tag = $n
  $ui[$n].Add_TextChanged({ param($s) Update-Preview $s.Tag })
  $panel = $ui["$($n)Panel"]
  $panel.Tag = $n
  $panel.Add_PreviewDragOver({ param($s, $e) $e.Effects = [Windows.DragDropEffects]::Copy; $e.Handled = $true })
  $panel.Add_PreviewDrop({
    param($s, $e)
    $e.Handled = $true
    $files = $e.Data.GetData([Windows.DataFormats]::FileDrop)
    if (-not $files) { return }
    $n = $s.Tag
    $want = if ($n -eq "video") { "video" } else { "picture" }
    if ((Get-FileKind $files[0]) -ne $want) { Show-Message "ช่องนี้รับเฉพาะไฟล์$(if ($want -eq 'video') { 'วิดีโอ' } else { 'รูป' })"; return }
    $ui[$n].Text = $files[0]
  })
  Update-Preview $n
}
foreach ($k in $thumbStyles.Keys) { [void]$ui.thumbStyleBox.Items.Add($thumbStyles[$k]) }
$ui.thumbStyleBox.SelectedIndex = @($thumbStyles.Keys).IndexOf($script:thumbStyle)
$ui.thumbStyleBox.Add_SelectionChanged({
  if ($ui.thumbStyleBox.SelectedIndex -lt 0) { return }
  $script:thumbStyle = @($thumbStyles.Keys)[$ui.thumbStyleBox.SelectedIndex]
  Update-ThumbSizes
  Save-Settings
})
foreach ($k in $thumbSizes.Keys) { [void]$ui.thumbBox.Items.Add($k) }
$ui.thumbBox.SelectedItem = $script:thumbSize
$ui.thumbBox.Add_SelectionChanged({
  if (-not $ui.thumbBox.SelectedItem) { return }
  $script:thumbSize = [string]$ui.thumbBox.SelectedItem
  Update-ThumbSizes
  Save-Settings
})
Update-ThumbSizes

# ---------- Settings → Interface ----------
$ui.themeBox.Items.Add("🌙  Dark") | Out-Null
$ui.themeBox.Items.Add("☀  Light") | Out-Null
$script:pickAccent = $uiAccent
function Update-AccentList {
  $ui.accentList.Children.Clear()
  foreach ($name in $accents.Keys) {
    $c = $accents[$name]
    $sel = ($name -eq $script:pickAccent)
    $ring = if ($sel) { if ($uiTheme -eq "Light") { "#1D2230" } else { "#FFFFFF" } } else { "#00000000" }
    $x = "<Border xmlns='http://schemas.microsoft.com/winfx/2006/xaml/presentation' Width='38' Height='38' CornerRadius='19' Margin='0,0,10,8' BorderThickness='2' BorderBrush='$ring' Cursor='Hand' ToolTip='$name'>" +
         "<Border Margin='3' CornerRadius='15'><Border.Background><LinearGradientBrush StartPoint='0,0' EndPoint='1,1'><GradientStop Color='#$($c[0])' Offset='0'/><GradientStop Color='#$($c[1])' Offset='1'/></LinearGradientBrush></Border.Background></Border></Border>"
    $b = [Windows.Markup.XamlReader]::Parse($x)
    $b.Tag = $name
    $b.Add_MouseLeftButtonUp({ param($sender, $e) $script:pickAccent = [string]$sender.Tag; Update-AccentList })
    [void]$ui.accentList.Children.Add($b)
  }
  $ui.accentName.Text = $script:pickAccent
}
function Show-Settings {
  $ui.themeBox.SelectedIndex = if ($uiTheme -eq "Light") { 1 } else { 0 }
  $script:pickAccent = $uiAccent
  Update-AccentList
  $ui.settingsOverlay.Visibility = "Visible"
}
$hideSettings = { $ui.settingsOverlay.Visibility = "Collapsed" }
$ui.settingsBtn.Add_Click({ Show-Settings })
$ui.settingsClose.Add_Click($hideSettings)
$ui.settingsCancel.Add_Click($hideSettings)
$ui.settingsApply.Add_Click({
  $newTheme = if ($ui.themeBox.SelectedIndex -eq 1) { "Light" } else { "Dark" }
  if ($newTheme -eq $uiTheme -and $script:pickAccent -eq $uiAccent) { & $hideSettings; return }
  if ($script:proc -and -not $script:proc.HasExited) { Show-Message "กำลังสร้างงานอยู่ รอให้เสร็จก่อนแล้วค่อยเปลี่ยนหน้าตา"; return }
  $script:uiTheme = $newTheme; $script:uiAccent = $script:pickAccent
  Save-Settings
  # เปิดหน้าต่างใหม่ด้วยธีมใหม่
  Start-Process -FilePath $env:SELF -WindowStyle Hidden
  $window.Close()
})

# ---------- เมนู Checkpoint / LoRA จากโฟลเดอร์ models ----------
function Get-ModelFiles($sub) {
  $dir = Join-Path $models $sub
  if (-not (Test-Path -LiteralPath $dir)) { return @() }
  return @(Get-ChildItem -LiteralPath $dir -Filter *.safetensors -File | Sort-Object Name | ForEach-Object Name)
}
function Update-CkptList {
  $keep = [string]$ui.ckpt.SelectedItem
  $ui.ckpt.Items.Clear()
  [void]$ui.ckpt.Items.Add("Auto")
  foreach ($n in Get-ModelFiles "diffusion_models") { [void]$ui.ckpt.Items.Add($n) }
  $ui.ckpt.SelectedIndex = [Math]::Max(0, $ui.ckpt.Items.IndexOf($keep))
}
$script:loraSync = $false
function Update-LoraList {
  $script:loraSync = $true
  try {
    $ui.loraPick.Items.Clear()
    [void]$ui.loraPick.Items.Add("None")
    # LoRA เร่งความเร็วอยู่ในเมนู Speed LoRA แล้ว
    foreach ($n in Get-ModelFiles "loras") { if ($n -notmatch '^(pika_h3_flex|anyflow2_)') { [void]$ui.loraPick.Items.Add($n) } }
    $cur = $ui.lora.Text
    if ($cur) {
      $name = Split-Path -Leaf $cur
      $i = $ui.loraPick.Items.IndexOf($name)
      if ($i -lt 0) { $i = $ui.loraPick.Items.Add($cur) }
      $ui.loraPick.SelectedIndex = $i
    } else { $ui.loraPick.SelectedIndex = 0 }
  } finally { $script:loraSync = $false }
}
$ui.loraPick.Add_SelectionChanged({
  if ($script:loraSync -or $ui.loraPick.SelectedIndex -lt 0) { return }
  $ui.lora.Text = if ($ui.loraPick.SelectedIndex -eq 0) { "" } else { [string]$ui.loraPick.SelectedItem }
})
$ui.lora.Add_TextChanged({ if (-not $script:loraSync) { Update-LoraList } })
$ui.ckpt.Add_DropDownOpened({ Update-CkptList })
$ui.loraPick.Add_DropDownOpened({ Update-LoraList })
Update-CkptList
Update-LoraList
if ($script:savedData -and $script:savedData.ckpt) { $i = $ui.ckpt.Items.IndexOf([string]$script:savedData.ckpt); if ($i -ge 0) { $ui.ckpt.SelectedIndex = $i } }
function Set-Checkpoint($line) {
  if ($ui.ckpt.SelectedIndex -le 0) {
    # Auto: ใช้รุ่น INT8 ถ้ามีไฟล์ในเครื่อง (ภาพนิ่งยังใช้ INT4 เพราะไม่มีรุ่น INT8)
    $auto = @{ "minimax-h3-fl2va-int4.safetensors" = "minimax_h3_fl2va_pruned_int8_convrot.safetensors"; "minimax-h3-ref2va-int4.safetensors" = "minimax_h3_ref2va_pruned_int8_convrot.safetensors" }
    foreach ($k in $auto.Keys) {
      if ($line.Contains("--checkpoint $k") -and (Test-Path -LiteralPath (Join-Path $models "diffusion_models\$($auto[$k])"))) {
        $line = $line.Replace("--checkpoint $k", "--checkpoint $($auto[$k])") -replace '--quant dit=w4a8', '--quant dit=int8'
      }
    }
    return $line
  }
  $name = [string]$ui.ckpt.SelectedItem
  $line = $line -replace '--checkpoint \S+', "--checkpoint `"$name`""
  # โมเดล INT8 ใช้ค่า quant คนละแบบกับ INT4
  if ($name -match '(?i)int8') { $line = $line -replace '--quant dit=w4a8', '--quant dit=int8' }
  return $line
}
$ui.imageClear.Add_Click({ $ui.image.Text = "" })
$ui.lastClear.Add_Click({ $ui.last.Text = "" })
$ui.videoClear.Add_Click({ $ui.video.Text = "" })
$ui.loraClear.Add_Click({ $ui.lora.Text = "" })
$ui.outBrowse.Add_Click({
  $d = New-Object System.Windows.Forms.FolderBrowserDialog
  if ($d.ShowDialog() -eq "OK") { $ui.outDir.Text = $d.SelectedPath }
})

# พับ/กางส่วนต่าง ๆ
function Switch-Panel($panel) {
  $panel.Visibility = if ($panel.Visibility -eq "Visible") { "Collapsed" } else { "Visible" }
  return ($panel.Visibility -eq "Visible")
}
$ui.advBtn.Add_Click({ $open = Switch-Panel $ui.advPanel; $ui.advBtn.Content = if ($open) { "Advanced  ▴" } else { "Advanced  ▾" } })
$ui.logBtn.Add_Click({ [void](Switch-Panel $ui.log) })
$ui.aiSettingsBtn.Add_Click({ [void](Switch-Panel $ui.aiSetup) })
$ui.aiIdea.Add_TextChanged({ $ui.aiIdeaHint.Visibility = if ($ui.aiIdea.Text) { "Collapsed" } else { "Visible" } })

# ---------- Long Video: รายการช็อต ----------
$shotXaml = @'
<Border xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        Background="{DynamicResource CardBg}" BorderBrush="#2C303B" BorderThickness="1" CornerRadius="12" Padding="12,10,8,12" Margin="0,0,0,8">
  <StackPanel>
    <DockPanel>
      <Button x:Name="del" DockPanel.Dock="Right" Style="{DynamicResource Icon}" Content="&#xE74D;" ToolTip="Remove shot"/>
      <Button x:Name="down" DockPanel.Dock="Right" Style="{DynamicResource Icon}" Content="&#xE74B;" ToolTip="Move down"/>
      <Button x:Name="up" DockPanel.Dock="Right" Style="{DynamicResource Icon}" Content="&#xE74A;" ToolTip="Move up"/>
      <ComboBox x:Name="sec" DockPanel.Dock="Right" Width="82" Margin="0,0,6,0"/>
      <Border Width="24" Height="24" CornerRadius="7" Background="#33C83A48" Margin="0,0,9,0" VerticalAlignment="Center">
        <TextBlock FontFamily="Segoe MDL2 Assets" Text="&#xE714;" Foreground="#E0767D" FontSize="11" HorizontalAlignment="Center" VerticalAlignment="Center"/>
      </Border>
      <TextBlock x:Name="title" FontWeight="SemiBold" VerticalAlignment="Center"/>
      <CheckBox x:Name="chain" Content="Continue" IsChecked="True" Margin="12,0,0,0" VerticalAlignment="Center" FontSize="12"
                ToolTip="Start from the last frame of the previous shot. Untick for a cut to a new scene."/>
    </DockPanel>
    <TextBox x:Name="text" Height="96" Margin="0,10,4,0" AcceptsReturn="True" TextWrapping="Wrap" VerticalScrollBarVisibility="Auto"/>
  </StackPanel>
</Border>
'@
$secOptions = @(3, 5, 9, 10)
$rates = @(67, 28)  # วินาทีที่ใช้สร้างต่อ 1 วินาทีของวิดีโอ ที่ 1280x704 (Sharp, Draft)
$script:shotCards = New-Object System.Collections.ArrayList

function Update-LongSummary {
  $total = 0
  foreach ($c in $script:shotCards) { $total += $secOptions[[Math]::Max(0, $c.sec.SelectedIndex)] }
  $wh = ([string]$ui.size.SelectedItem) -split 'x'
  $px = ([int]$wh[0] * [int]$wh[1]) / (1280 * 704)
  # ช็อตที่ต่อกันแบบ window ต้องสร้างช่วงที่ซ้อนกันเพิ่ม (~1.46 เท่า)
  $work = 0; $parts = 0
  for ($i = 0; $i -lt $script:shotCards.Count; $i++) {
    $c = $script:shotCards[$i]
    $sec = $secOptions[[Math]::Max(0, $c.sec.SelectedIndex)]
    $joined = ($i -gt 0 -and $c.chain.IsChecked) -or ($i + 1 -lt $script:shotCards.Count -and $script:shotCards[$i + 1].chain.IsChecked)
    if (-not ($i -gt 0 -and $c.chain.IsChecked)) { $parts++ }
    $work += if ($joined) { $sec * 124 / 85 } else { $sec }
  }
  $rate = $rates[[Math]::Max(0, $ui.longQuality.SelectedIndex)]
  if (Get-Command Get-SpeedChoice -ErrorAction SilentlyContinue) {
    $isRef = (@(Get-RefPictures).Count -gt 0)
    switch (Get-SpeedChoice $isRef) { "pika" { $rate = 20 } "anyflow" { $rate = 15 } default { if ($isRef) { $rate = 140 } } }
  }
  $mins = [Math]::Ceiling(($work * $rate * $px + 20 * $parts) / 60)
  $len = if ($total -ge 60) { "{0}:{1:00} min" -f [Math]::Floor($total / 60), ($total % 60) } else { "$total sec" }
  $ui.longSummary.Text = "$($script:shotCards.Count) shot$(if ($script:shotCards.Count -ne 1) { 's' })  ·  $len  ·  about $mins min to make"
}

function Update-ShotCards {
  for ($i = 0; $i -lt $script:shotCards.Count; $i++) {
    $c = $script:shotCards[$i]
    $c.title.Text = "Shot $($i + 1)"
    $c.chain.Visibility = if ($i -gt 0) { "Visible" } else { "Collapsed" }
    $c.up.IsEnabled = ($i -gt 0)
    $c.down.IsEnabled = ($i -lt $script:shotCards.Count - 1)
    $c.del.IsEnabled = ($script:shotCards.Count -gt 1)
  }
  Update-LongSummary
}

function Find-ShotCard($root) {
  for ($i = 0; $i -lt $script:shotCards.Count; $i++) { if ($script:shotCards[$i].root -eq $root) { return $i } }
  return -1
}

function Add-Shot($prompt, $seconds, $chain) {
  $root = [Windows.Markup.XamlReader]::Parse((Convert-Theme $shotXaml))
  $c = @{ root = $root }
  foreach ($n in "del", "down", "up", "sec", "title", "chain", "text") { $c[$n] = $root.FindName($n) }
  foreach ($o in $secOptions) { [void]$c.sec.Items.Add("$o sec") }
  $best = 1
  if ($seconds) { for ($i = 0; $i -lt $secOptions.Count; $i++) { if ([Math]::Abs($secOptions[$i] - [int]$seconds) -lt [Math]::Abs($secOptions[$best] - [int]$seconds)) { $best = $i } } }
  $c.sec.SelectedIndex = $best
  $c.text.Text = [string]$prompt
  $c.chain.IsChecked = ($chain -ne $false)
  foreach ($b in $c.del, $c.up, $c.down) { $b.Tag = $root }
  $c.del.Add_Click({ param($s) $i = Find-ShotCard $s.Tag; if ($i -ge 0) { $ui.shotList.Children.RemoveAt($i); $script:shotCards.RemoveAt($i); Update-ShotCards } })
  $c.up.Add_Click({ param($s) Move-Shot (Find-ShotCard $s.Tag) -1 })
  $c.down.Add_Click({ param($s) Move-Shot (Find-ShotCard $s.Tag) 1 })
  $c.sec.Add_SelectionChanged({ Update-LongSummary })
  $c.chain.Add_Checked({ Update-LongSummary })
  $c.chain.Add_Unchecked({ Update-LongSummary })
  [void]$script:shotCards.Add($c)
  [void]$ui.shotList.Children.Add($root)
  Update-ShotCards
  return $c
}

function Move-Shot($i, $dir) {
  $j = $i + $dir
  if ($i -lt 0 -or $j -lt 0 -or $j -ge $script:shotCards.Count) { return }
  $c = $script:shotCards[$i]
  $script:shotCards.RemoveAt($i); $script:shotCards.Insert($j, $c)
  $ui.shotList.Children.RemoveAt($i); $ui.shotList.Children.Insert($j, $c.root)
  Update-ShotCards
}

function Get-LongShots {
  $list = @()
  foreach ($c in $script:shotCards) {
    $list += [ordered]@{ prompt = $c.text.Text; seconds = $secOptions[[Math]::Max(0, $c.sec.SelectedIndex)]; chain = [bool]$c.chain.IsChecked }
  }
  return $list
}

function Set-LongShots($shots) {
  $ui.shotList.Children.Clear(); $script:shotCards.Clear()
  foreach ($s in @($shots)) { if ($s) { [void](Add-Shot $s.prompt $s.seconds $s.chain) } }
  if ($script:shotCards.Count -eq 0) { [void](Add-Shot "" 5 $true) }
}

# แทน {ชื่อ} ด้วยคำบรรยายตัวละคร
function Get-Characters {
  $map = @{}
  foreach ($line in ($ui.longChars.Text -split "`r?`n")) {
    if ($line -match '^\s*\{?([^:{}]+?)\}?\s*:\s*(.+?)\s*$') { $map[$matches[1].Trim()] = $matches[2] }
  }
  return $map
}

# ---------- ช่องรูปอ้างอิง: Character / Setting / Object / Audio ----------
$slotXaml = @'
<Border xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        Background="{DynamicResource CardBg}" BorderBrush="#2C303B" BorderThickness="1" CornerRadius="10" Padding="6" Margin="0,0,0,6" AllowDrop="True">
  <DockPanel>
    <Border x:Name="banner" DockPanel.Dock="Top" Visibility="Collapsed" CornerRadius="8" Background="#0C0D11" Margin="0,0,0,6" Padding="2"><Image x:Name="bannerImg" Stretch="Uniform"/></Border>
    <Button x:Name="del" DockPanel.Dock="Right" Style="{DynamicResource Icon}" Content="&#xE711;" ToolTip="Remove"/>
    <Button x:Name="browse" DockPanel.Dock="Right" Content="Choose" Margin="6,0,2,0" VerticalAlignment="Center"/>
    <Border x:Name="box" Width="40" Height="40" CornerRadius="8" Background="#0C0D11" BorderBrush="#40C83A48" BorderThickness="1" Margin="0,0,10,0" VerticalAlignment="Center">
      <Grid>
        <TextBlock x:Name="glyph" FontFamily="Segoe MDL2 Assets" FontSize="16" Foreground="#D9646C" HorizontalAlignment="Center" VerticalAlignment="Center"/>
        <Image x:Name="thumb" Stretch="UniformToFill"/>
      </Grid>
    </Border>
    <StackPanel VerticalAlignment="Center">
      <TextBlock x:Name="title" FontSize="12" FontWeight="SemiBold"/>
      <TextBlock x:Name="file" FontSize="11" Foreground="#8A93A3" TextTrimming="CharacterEllipsis"/>
    </StackPanel>
  </DockPanel>
</Border>
'@
$refKinds = [ordered]@{
  character = @{ name = "Character"; plural = "Characters"; max = 4; min = 1; glyph = [string][char]0xE77B; size = "0.92mp" }
  setting   = @{ name = "Setting";   plural = "Background / setting"; max = 4; min = 1; glyph = [string][char]0xE909; size = "0.92mp" }
  object    = @{ name = "Object";    plural = "Objects"; max = 3; min = 0; glyph = [string][char]0xE7B8; size = "512x512" }
  audio     = @{ name = "Audio";     plural = "Audio  ·  voice or music"; max = 2; min = 0; glyph = [string][char]0xE8D6; size = "" }
}
$imageFilter = "Pictures|*.png;*.jpg;*.jpeg;*.webp"
$audioFilter = "Audio|*.wav;*.mp3;*.flac;*.ogg;*.m4a"
$script:refGroups = $null

function Set-SlotPath($row, $path) {
  $row.path = [string]$path
  $row.thumb.Source = $null
  if ($row.path -and $row.kind -ne "audio" -and (Test-Path -LiteralPath $row.path)) {
    try {
      $b = New-Object Windows.Media.Imaging.BitmapImage
      $b.BeginInit(); $b.CacheOption = "OnLoad"; $b.DecodePixelWidth = 240; $b.UriSource = New-Object Uri($row.path); $b.EndInit()
      $row.thumb.Source = $b
    } catch {}
  }
  Update-RefBoard
}

function Add-RefSlot($kind, $path) {
  $g = $script:refGroups[$kind]
  if ($g.rows.Count -ge $refKinds[$kind].max) { return }
  $root = [Windows.Markup.XamlReader]::Parse((Convert-Theme $slotXaml))
  $row = @{ root = $root; kind = $kind; path = "" }
  foreach ($n in "del", "browse", "glyph", "thumb", "title", "file", "box", "banner", "bannerImg") { $row[$n] = $root.FindName($n) }
  Set-SlotBoxSize $row
  $row.glyph.Text = $refKinds[$kind].glyph
  $row.browse.Tag = $row; $row.del.Tag = $row; $root.Tag = $row
  $row.browse.Add_Click({
    param($s)
    $r = $s.Tag
    $dlg = New-Object Microsoft.Win32.OpenFileDialog
    $dlg.Filter = if ($r.kind -eq "audio") { $audioFilter } else { $imageFilter }
    if ($dlg.ShowDialog()) { Set-SlotPath $r $dlg.FileName }
  })
  $row.del.Add_Click({ param($s) Remove-RefSlot $s.Tag })
  $root.Add_PreviewDragOver({ param($s, $e) $e.Effects = [Windows.DragDropEffects]::Copy; $e.Handled = $true })
  $root.Add_PreviewDrop({
    param($s, $e)
    $e.Handled = $true
    $files = $e.Data.GetData([Windows.DataFormats]::FileDrop)
    if (-not $files) { return }
    $r = $s.Tag
    $want = if ($r.kind -eq "audio") { "audio" } else { "picture" }
    if ((Get-FileKind $files[0]) -ne $want) { Show-Message "ช่องนี้รับเฉพาะไฟล์$(if ($want -eq 'audio') { 'เสียง' } else { 'รูป' })"; return }
    Set-SlotPath $r $files[0]
  })
  [void]$g.rows.Add($row)
  [void]$g.list.Children.Add($root)
  if ($path) { Set-SlotPath $row $path } else { Update-RefBoard }
}

function Remove-RefSlot($row) {
  $g = $script:refGroups[$row.kind]
  if ($g.rows.Count -le $refKinds[$row.kind].min) { Set-SlotPath $row ""; return }
  $i = $g.rows.IndexOf($row)
  $g.rows.RemoveAt($i); $g.list.Children.RemoveAt($i)
  Update-RefBoard
}

# รูปที่เลือกแล้ว เรียงเป็น <Picture 1..n>: ตัวละคร -> ฉาก -> สิ่งของ
function Get-RefPictures {
  $out = @(); $n = 0
  if (-not $script:refGroups) { return $out }
  foreach ($k in "character", "setting", "object") {
    $i = 0
    foreach ($r in $script:refGroups[$k].rows) {
      $i++
      if ($r.path) { $n++; $out += @{ path = $r.path; kind = $k; n = $n; label = "$k $i"; ref = "$($r.path):$($refKinds[$k].size)" } }
    }
  }
  return $out
}
function Get-RefAudio {
  if (-not $script:refGroups -or $ui.mode.SelectedIndex -ne 4) { return @() }
  return @($script:refGroups["audio"].rows | Where-Object { $_.path } | ForEach-Object { $_.path })
}
function Get-RefSlots {
  $out = @()
  foreach ($k in $refKinds.Keys) { foreach ($r in $script:refGroups[$k].rows) { $out += [ordered]@{ kind = $k; path = $r.path } } }
  return $out
}
function Test-LongRefs { return (@(Get-RefPictures).Count -gt 0) }

function Update-RefBoard {
  if (-not $script:refGroups) { return }
  $pics = @(Get-RefPictures)
  foreach ($k in $refKinds.Keys) {
    $g = $script:refGroups[$k]
    $g.box.Visibility = if ($k -ne "audio" -or $ui.mode.SelectedIndex -eq 4) { "Visible" } else { "Collapsed" }
    $g.add.Visibility = if ($g.rows.Count -lt $refKinds[$k].max) { "Visible" } else { "Collapsed" }
    $i = 0
    foreach ($r in $g.rows) {
      $i++
      $p = $pics | Where-Object { $_.path -eq $r.path -and $_.kind -eq $k } | Select-Object -First 1
      $r.title.Text = "$($refKinds[$k].name) $i" + $(if ($p) { "  ·  <Picture $($p.n)>" } elseif ($k -eq "audio" -and $r.path) { "  ·  <Audio $i>" } else { "" })
      $r.file.Text = if ($r.path) { Split-Path -Leaf $r.path } else { "Empty  ·  drop a file here or press Choose" }
      Set-SlotBoxSize $r
    }
  }
  $ui.refHint.Text = if ($pics.Count) { "Write <Picture 1>, <Picture 2> … in the prompt, or let the AI write it from these pictures. Empty boxes are skipped." }
    elseif ($ui.mode.SelectedIndex -eq 5) { "Optional. Add pictures to keep the same people, places and things in every shot." }
    else { "Add at least one picture." }
  if (Get-Command Update-AiButton -ErrorAction SilentlyContinue) { Update-AiButton }
}

function Build-RefBoard($slots) {
  $ui.refGroups.Children.Clear()
  $script:refGroups = [ordered]@{}
  foreach ($k in $refKinds.Keys) {
    $box = New-Object Windows.Controls.StackPanel
    $head = New-Object Windows.Controls.DockPanel
    $head.Margin = "0,16,0,6"
    $add = New-Object Windows.Controls.Button
    $add.Content = "+  Add"; $add.Tag = $k
    $add.Style = $window.FindResource("Ghost"); $add.Padding = "8,2"
    [Windows.Controls.DockPanel]::SetDock($add, "Right")
    $add.Add_Click({ param($s) Add-RefSlot $s.Tag "" })
    $lab = New-Object Windows.Controls.TextBlock
    $lab.Text = $refKinds[$k].plural; $lab.Style = $window.FindResource("Label"); $lab.Margin = "0"; $lab.VerticalAlignment = "Center"
    [void]$head.Children.Add($add); [void]$head.Children.Add($lab)
    $list = New-Object Windows.Controls.StackPanel
    [void]$box.Children.Add($head); [void]$box.Children.Add($list)
    [void]$ui.refGroups.Children.Add($box)
    $script:refGroups[$k] = @{ box = $box; add = $add; list = $list; rows = New-Object System.Collections.ArrayList }
  }
  foreach ($s in @($slots)) { if ($s -and $refKinds.Contains([string]$s.kind)) { Add-RefSlot ([string]$s.kind) ([string]$s.path) } }
  foreach ($k in $refKinds.Keys) { while ($script:refGroups[$k].rows.Count -lt $refKinds[$k].min) { Add-RefSlot $k "" } }
  Update-RefBoard
}

function Build-Storyboard {
  $map = Get-Characters
  $list = New-Object System.Collections.ArrayList
  $shots = @(Get-LongShots)
  $pics = @(Get-RefPictures)
  $useRefs = ($pics.Count -gt 0)
  for ($i = 0; $i -lt $shots.Count; $i++) {
    $t = $shots[$i].prompt.Trim()
    foreach ($k in $map.Keys) { $t = $t -replace ('\{' + [regex]::Escape($k) + '\}'), $map[$k].Replace('$', '$$') }
    $t = $t -replace '\[Shot \d+\]', "[Shot $($i + 1)]"
    if ($useRefs) {
      if ($t -notmatch 'subject_definitions\s*:') {
        $snd = "Natural ambient sound that fits the scene."; $mus = "N/A"
        if ($t -match '(?s)integrated_multimodal_description\s*:\s*(.*?)\s*(?=overall_soundscape\s*:|non_diegetic_music\s*:|$)') {
          $body = $matches[1]
          if ($t -match '(?s)overall_soundscape\s*:\s*(.*?)\s*(?=non_diegetic_music\s*:|$)') { $snd = $matches[1] }
          if ($t -match '(?s)non_diegetic_music\s*:\s*(.*?)\s*$') { $mus = $matches[1] }
          $t = $body -replace '^\s*\[Shot \d+\]\s*', ''
        }
        $subs = ($pics | ForEach-Object {
          $n = $_.n
          switch ($_.kind) {
            "character" { "<Subject $n>: The person from <Picture $n>, keeping the exact face, hair and clothes." }
            "setting"   { "<Subject $n>: The place shown in <Picture $n>, used as the background and setting." }
            default     { "<Subject $n>: The object from <Picture $n>, keeping its exact shape, colour and details." }
          } }) -join "`n"
        $keep = ($pics | ForEach-Object {
          $n = $_.n
          switch ($_.kind) {
            "character" { "<Subject $n>: face and identity fully_preserved from <Picture $n>." }
            "setting"   { "<Subject $n>: layout, colours and lighting of the place preserved from <Picture $n>." }
            default     { "<Subject $n>: shape, colour and details fully_preserved from <Picture $n>." }
          } }) -join "`n"
        $t = "subject_definitions:`n$subs`n`nsummary:`n[reference generation] $((($t -replace '(?s)\(S\d\)\s*<d>.*?</d>', '' -replace '\s+', ' ').Trim()))`n`nretention_analysis:`n$keep`n`ndetailed_description:`n[Shot $($i + 1)] $t`n`noverall_soundscape: $snd`n`nnon_diegetic_music: $mus"
      }
    } elseif ($t -notmatch 'integrated_multimodal_description\s*:') {
      $t = "integrated_multimodal_description: [Shot $($i + 1)] $t`n`noverall_soundscape: Natural ambient sound that fits the scene.`n`nnon_diegetic_music: N/A"
    }
    $o = [ordered]@{ prompt = $t; seconds = $shots[$i].seconds }
    if ($useRefs) { $o.ref = @($pics | ForEach-Object { $_.ref }) }
    if ($i -gt 0) { $o.chain = $shots[$i].chain }
    [void]$list.Add($o)
  }
  return @{ json = (ConvertTo-Json -InputObject @{ shots = $list.ToArray() } -Depth 5); shots = $shots; items = $list.ToArray() }
}

# ---------- แบ่งวิดีโอยาวเป็นช่วง: ช็อตที่ติ๊ก Continue รวมเป็นงานเดียวแบบ context window ----------
$winFrames = 124; $winOverlap = 39
function Get-ShotFrames($sec) { return 17 * [Math]::Round(($sec * 24 - 5) / 17) + 5 }

function Build-LongSegments {
  $sb = Build-Storyboard
  $items = @($sb.items)
  $runs = @(); $cur = @()
  for ($i = 0; $i -lt $items.Count; $i++) {
    if ($i -gt 0 -and -not $items[$i].chain -and $cur.Count) { $runs += ,@($cur); $cur = @() }
    $cur += $i
  }
  if ($cur.Count) { $runs += ,@($cur) }
  $segs = @()
  foreach ($run in $runs) {
    $fr = @($run | ForEach-Object { Get-ShotFrames $items[$_].seconds })
    $secs = 0; foreach ($i in $run) { $secs += $items[$i].seconds }
    if ($run.Count -eq 1) {
      $segs += @{ shots = $run; frames = $fr[0]; seconds = $secs; windowed = $false; windows = 1; prompt = $items[$run[0]].prompt }
      continue
    }
    $sum = 0; foreach ($x in $fr) { $sum += $x }
    $total = 17 * [Math]::Round(($sum - 5) / 17) + 5
    $stride = $winFrames - $winOverlap
    $nwin = [Math]::Ceiling(($total - $winOverlap) / $stride)
    $beats = @()
    for ($k = 0; $k -lt $nwin; $k++) {
      $center = [Math]::Min($total - 1, $k * $stride + [int]($winFrames / 2))
      $acc = 0; $pick = $run[-1]
      for ($j = 0; $j -lt $run.Count; $j++) { $acc += $fr[$j]; if ($center -lt $acc) { $pick = $run[$j]; break } }
      # ช่วงที่ต่อกันคือช็อตเดียวกัน ถ้าใส่เลข [Shot 2] โมเดลจะตัดภาพเอง
      $beats += ($items[$pick].prompt -replace '\[Shot \d+\]', "[Shot $($run[0] + 1)]")
    }
    $segs += @{ shots = $run; frames = $total; seconds = $secs; windowed = $true; windows = $nwin; prompt = ($beats -join "`n||`n") }
  }
  return @{ segments = $segs; json = $sb.json; shots = $sb.shots }
}

function Build-SegmentArguments($seg, $promptFile, $file, $seed) {
  $sharp = ($ui.longQuality.SelectedIndex -le 0)
  $isRef = Test-LongRefs
  $sp = Get-SpeedArgs $isRef $seg.windowed
  $ck = if ($isRef) { "minimax-h3-ref2va-int4.safetensors" } else { "minimax-h3-fl2va-int4.safetensors" }
  $a = @("render --models `"$models`" --checkpoint $ck --quant dit=w4a8 --size $($ui.size.SelectedItem)")
  $a += if ($sharp) { "--quant vae-video-dec=int8:bf16 --crf 12" } else { "--quant vae-video-dec=int8 --crf 16" }
  $a += $sp.args
  if ($ui.lora.Text) { $a += "--lora `"$($ui.lora.Text):$($ui.loraStrength.Text):branch`"" }
  $steps = $ui.steps.Text.Trim()
  if (-not $steps -and -not $sp.few) { $steps = if ($sharp) { [Math]::Max(30, [int]$sp.steps) } else { 25 } }
  if (-not $steps -and $sp.steps) { $steps = $sp.steps }
  if ($steps) { $a += "--steps $steps" }
  $a += Get-PatchArgs ($sp.few -and -not $ui.steps.Text.Trim()) $isRef $seg.windowed $sharp
  # โหมด window ใช้ได้เฉพาะ CFG 1.0
  $cfg = if ($seg.windowed) { $sp.cfg } elseif ($ui.cfg.Text.Trim()) { $ui.cfg.Text.Trim() } else { $sp.cfg }
  if ($cfg) { $a += "--cfg $cfg" }
  if ($isRef) { foreach ($p in @(Get-RefPictures)) { $a += "--ref `"$($p.ref)`"" } }
  $a += "--audio $(@('generate', 'generate', 'none')[$ui.audio.SelectedIndex]) --frames $($seg.frames)"
  if ($seg.windowed) { $a += "--window-frames $winFrames --window-overlap $winOverlap --window-blend pin" }
  if ($ui.vram.SelectedIndex -gt 0) { $a += "--vram-budget $($ui.vram.SelectedItem)" }
  if ($ui.gpu.SelectedIndex -gt 0) { $a += "--gpu-limit $($ui.gpu.SelectedItem)" }
  if ($ui.extra.Text.Trim()) { $a += $ui.extra.Text.Trim() }
  $a += "--preview on --seed $seed --prompt `"@$promptFile`" -o `"$file`""
  return (Set-Checkpoint ($a -join " "))
}

function Start-LongSegment {
  $i = $script:segIdx
  $seg = $script:longSegs[$i]
  $n = $script:longSegs.Count
  $base = if ($n -gt 1) { "$($script:longBase)_part$($i + 1)" } else { $script:longBase }
  $promptFile = "$base.txt"
  [IO.File]::WriteAllText($promptFile, $seg.prompt)
  $script:result = if ($n -gt 1) { "$base.mp4" } else { $script:longFinal }
  $script:logOut = "$($base)_log.txt"
  $script:logErr = "$($base)_err.txt"
  Remove-Item -LiteralPath $script:logOut, $script:logErr -ErrorAction SilentlyContinue
  $arguments = Build-SegmentArguments $seg $promptFile $script:result ($script:seedUsed + $i)
  $script:command = "tela $arguments"
  $script:segStarted = Get-Date
  $script:proc = Start-Process -FilePath $tela -ArgumentList $arguments -NoNewWindow -PassThru -RedirectStandardOutput $script:logOut -RedirectStandardError $script:logErr
  $null = $script:proc.Handle
}

function Join-LongParts {
  $ff = (Get-Command ffmpeg -ErrorAction SilentlyContinue).Source
  if (-not $ff) { throw "หา ffmpeg ไม่เจอ จึงต่อไฟล์ไม่ได้`nไฟล์แต่ละช่วงอยู่ที่ $($script:longBase)_part*.mp4" }
  $list = "$($script:longBase)_parts.txt"
  [IO.File]::WriteAllLines($list, @($script:segFiles | ForEach-Object { "file '$($_ -replace "'", "'\''")'" }))
  $p = Start-Process -FilePath $ff -ArgumentList "-loglevel error -y -f concat -safe 0 -i `"$list`" -c copy `"$($script:longFinal)`"" -NoNewWindow -PassThru -Wait
  if ($p.ExitCode -ne 0 -or -not (Test-Path -LiteralPath $script:longFinal)) { throw "ต่อไฟล์ไม่สำเร็จ`nไฟล์แต่ละช่วงอยู่ที่ $($script:longBase)_part*.mp4" }
  $script:result = $script:longFinal
}

$ui.shotAdd.Add_Click({ $c = Add-Shot "" 5 $true; [void]$c.text.Focus(); $c.root.BringIntoView() })
$ui.longQuality.Add_SelectionChanged({ Update-LongSummary })
$ui.size.Add_SelectionChanged({ Update-LongSummary })
$ui.longChars.Add_TextChanged({ $ui.longCharsHint.Visibility = if ($ui.longChars.Text) { "Collapsed" } else { "Visible" } })

$d = $script:savedData
if ($d -and $d.longChars) { $ui.longChars.Text = [string]$d.longChars }
if ($d -and $null -ne $d.longQuality) { $ui.longQuality.SelectedIndex = [int]$d.longQuality }
$slots = if ($d -and $d.refSlots) { @($d.refSlots) } else { @() }
if (-not $slots.Count -and $d -and $d.longRefs) { $slots = @([string]$d.longRefs -split "`r?`n" | Where-Object { $_ } | ForEach-Object { @{ kind = "character"; path = $_ } }) }
Build-RefBoard $slots
Set-LongShots $(if ($d -and $d.longShots) { @($d.longShots) } else { @() })

$script:proc = $null
$script:remaining = 0
$script:result = $null

# ---------- LoRA เร่งความเร็ว + ตัวเร่ง (patch) ----------
$speedFiles = @{ anyT2v = "anyflow2_h3_t2va_33b_4step_bf16.safetensors"; anyRef = "anyflow2_h3_ref2va_33b_4step_bf16.safetensors" }
function Test-RefMode {
  $m = $ui.mode.SelectedIndex
  return ($m -eq 3 -or $m -eq 4 -or ($m -eq 5 -and (Test-LongRefs)))
}
function Get-SpeedChoice($isRef) {
  $i = $ui.speedLora.SelectedIndex
  if ($i -le 0) { if ($isRef) { return "pika" } else { return "off" } }
  return @("", "off", "pika", "anyflow")[$i]
}
function Get-SpeedArgs($isRef, $windowed) {
  $c = Get-SpeedChoice $isRef
  if ($c -eq "pika") {
    if (-not $isRef) { return @{ error = "Pika Flex ใช้ได้เฉพาะโหมดที่มีรูปอ้างอิง (Swap, Ref → Video, Long Video ที่ใส่รูป)`nเลือก Auto, Off หรือ AnyFlow2 แทน" } }
    return @{ args = "--lora pika_h3_flex_ref2va_v1_bf16.safetensors:1.0:branch"; few = $true; cfg = "" }
  }
  if ($c -eq "anyflow") {
    $file = if ($isRef) { $speedFiles.anyRef } else { $speedFiles.anyT2v }
    if (-not (Test-Path -LiteralPath (Join-Path $models "loras\$file"))) { return @{ error = "ยังไม่มี AnyFlow2 ในเครื่อง`nไฟล์ที่ต้องมี: models\loras\$file" } }
    return @{ args = "--lora $($file):1.0:branch --sampler euler --shift 12/3"; steps = 4; few = $true; cfg = "1.0" }
  }
  $a = "--sampler euler --shift 6/3"
  if (-not $ui.lora.Text) { $a = "--lora none " + $a }
  if ($isRef) { return @{ args = $a; steps = 32; few = $false; cfg = $(if ($windowed) { "1.0" } else { "4.5" }) } }
  return @{ args = $a; steps = 25; few = $false; cfg = "1.0" }
}
function Get-PatchArgs($few, $isRef, $windowed, $noSpeedups) {
  $a = @()
  if ($ui.spark.IsChecked -and -not $noSpeedups) { $a += "--spark on --spark-topk 0.15 --spark-warmup 0.12" }
  if ($ui.stepCache.IsChecked -and -not $few -and -not $windowed -and -not $noSpeedups) { $a += "--step-cache tea --step-cache-thresh 0.30" }
  if ($ui.fp8.IsChecked) { $a += "--quant attn=fp8" }
  if ($ui.refCache.IsChecked -and $isRef -and -not $windowed) { $a += "--ref-cache auto" }
  return ($a -join " ")
}
function Update-SpeedNote {
  if (-not $ui.speedNote) { return }
  $m = $ui.mode.SelectedIndex
  $isRef = Test-RefMode
  $c = Get-SpeedChoice $isRef
  $t = switch ($c) {
    "pika"    { if ($isRef) { "6 steps  ·  fast, softer detail" } else { "Pika works only with pictures  ·  choose another" } }
    "anyflow" { $file = if ($isRef) { $speedFiles.anyRef } else { $speedFiles.anyT2v }
                if (Test-Path -LiteralPath (Join-Path $models "loras\$file")) { "4 steps  ·  fastest" } else { "Not installed  ·  needs $file" } }
    default   { if ($isRef) { "32 steps, CFG 4.5  ·  sharpest, about 8–10× slower" } else { "25 steps  ·  full quality" } }
  }
  if ($ui.speedLora.SelectedIndex -le 0) { $t = "Auto → $t" }
  if ($m -eq 5 -and $ui.longQuality.SelectedIndex -le 0) { $t += "  ·  Sharp skips Spark and Step cache" }
  if ($m -eq 5 -and $isRef -and $c -eq "off") { $t += "  ·  joined shots use CFG 1.0" }
  $ui.speedNote.Text = $t
}
$ui.speedLora.Add_SelectionChanged({ Update-SpeedNote; Update-LongSummary })
$ui.longQuality.Add_SelectionChanged({ Update-SpeedNote })
Update-SpeedNote

function Build-Arguments($file, $promptFile, $negFile, $seed) {
  $m = $ui.mode.SelectedIndex
  $a = @("render --models `"$models`"")
  $lora = $null
  if ($ui.lora.Text) { $lora = "--lora `"$($ui.lora.Text):$($ui.loraStrength.Text):branch`"" }
  $steps = $ui.steps.Text.Trim()

  if ($m -eq 0) {
    $a += "--checkpoint minimax-h3-image-int4.safetensors --quant dit=w4a8 --image-vae auto --size $($ui.size.SelectedItem)"
    $a += if ($lora) { $lora } else { "--lora none" }
    if ($ui.image.Text) { $a += "--ref `"$($ui.image.Text):640x768`"" }
  } elseif ($m -eq 3) {
    $sp = Get-SpeedArgs $true $false
    $a += "--checkpoint minimax-h3-ref2va-int4.safetensors --quant dit=w4a8 --quant vae-video-dec=int8 $($sp.args)"
    if ($lora) { $a += $lora }
    $a += "--ref `"$($ui.image.Text):0.92mp`" --ref `"$($ui.video.Text)`""
  } elseif ($m -eq 4) {
    $frames = @(73, 124, 209, 243)[$ui.length.SelectedIndex]
    $sp = Get-SpeedArgs $true $false
    $a += "--checkpoint minimax-h3-ref2va-int4.safetensors --quant dit=w4a8 --quant vae-video-dec=int8 $($sp.args)"
    if ($lora) { $a += $lora }
    foreach ($p in @(Get-RefPictures)) { $a += "--ref `"$($p.ref)`"" }
    foreach ($p in @(Get-RefAudio)) { $a += "--ref `"$p`"" }
    $a += "--size $($ui.size.SelectedItem) --frames $frames"
  } else {
    $frames = @(73, 124, 209, 243)[$ui.length.SelectedIndex]
    $sp = Get-SpeedArgs $false $false
    $a += "--checkpoint minimax-h3-fl2va-int4.safetensors --quant dit=w4a8 --quant vae-video-dec=int8 $($sp.args)"
    $a += "--size $($ui.size.SelectedItem) --frames $frames"
    if ($lora) { $a += $lora }
    if ($m -eq 2) {
      $a += "--first-frame `"$($ui.image.Text)`""
      if ($ui.last.Text) { $a += "--last-frame `"$($ui.last.Text)`"" }
    }
  }

  if ($m -ne 0) {
    if (-not $steps -and $sp.steps) { $steps = $sp.steps }
    $userSteps = $ui.steps.Text.Trim()
    $a += Get-PatchArgs ($sp.few -and -not $userSteps) ($m -eq 3 -or $m -eq 4) $false $false
  }
  if ($steps) { $a += "--steps $steps" }
  $cfgv = if ($ui.cfg.Text.Trim()) { $ui.cfg.Text.Trim() } elseif ($m -ne 0 -and $sp.cfg) { $sp.cfg } else { "" }
  if ($cfgv) { $a += "--cfg $cfgv" }
  if ($negFile) { $a += "--prompt-neg `"@$negFile`"" }
  if ($m -ne 0) {
    $audio = @($(if ($m -eq 3) { "forced" } else { "generate" }), "generate", "none")[$ui.audio.SelectedIndex]
    $a += "--audio $audio --crf $(@(16, 10, 23)[$ui.crf.SelectedIndex])"
  }
  if ($ui.vram.SelectedIndex -gt 0) { $a += "--vram-budget $($ui.vram.SelectedItem)" }
  if ($ui.gpu.SelectedIndex -gt 0) { $a += "--gpu-limit $($ui.gpu.SelectedItem)" }
  if ($ui.extra.Text.Trim()) { $a += $ui.extra.Text.Trim() }
  $a += "--preview on --seed $seed --prompt `"@$promptFile`" -o `"$file`""
  return (Set-Checkpoint ($a -join " "))
}

function Build-LongArguments($file, $jsonFile, $seed) {
  $q = @("--spark off --step-cache off --steps 30 --quant vae-video-dec=int8:bf16 --crf 12",
         "--spark on --spark-topk 0.15 --spark-warmup 0.12 --step-cache tea --step-cache-thresh 0.30 --steps 25 --quant vae-video-dec=int8 --crf 16")[[Math]::Max(0, $ui.longQuality.SelectedIndex)]
  if (Test-LongRefs) {
    $a = @("render --models `"$models`" --checkpoint minimax-h3-ref2va-int4.safetensors --quant dit=w4a8 $q --size $($ui.size.SelectedItem)")
    $a += "--lora pika_h3_flex_ref2va_v1_bf16.safetensors:1.0:branch"
    if ($ui.lora.Text) { $a += "--lora `"$($ui.lora.Text):$($ui.loraStrength.Text):branch`"" }
    if ($ui.cfg.Text.Trim()) { $a += "--cfg $($ui.cfg.Text.Trim())" }
  } else {
    $a = @("render --models `"$models`" --checkpoint minimax-h3-fl2va-int4.safetensors --quant dit=w4a8 $q --sampler euler --shift 6/3 --size $($ui.size.SelectedItem)")
    $a += if ($ui.lora.Text) { "--lora `"$($ui.lora.Text):$($ui.loraStrength.Text):branch`"" } else { "--lora none" }
    $a += "--cfg $(if ($ui.cfg.Text.Trim()) { $ui.cfg.Text.Trim() } else { '1.0' })"
  }
  $a += "--audio $(@('generate', 'generate', 'none')[$ui.audio.SelectedIndex])"
  if ($ui.vram.SelectedIndex -gt 0) { $a += "--vram-budget $($ui.vram.SelectedItem)" }
  if ($ui.gpu.SelectedIndex -gt 0) { $a += "--gpu-limit $($ui.gpu.SelectedItem)" }
  if ($ui.extra.Text.Trim()) { $a += $ui.extra.Text.Trim() }
  $a += "--preview on --seed $seed --shots `"@$jsonFile`" -o `"$file`""
  return ($a -join " ")
}

# ความคืบหน้าของวิดีโอยาว: นับช็อตที่เสร็จ + ขั้นในช็อตปัจจุบัน
function Get-LongProgress($raw, $elapsed) {
  $segs = @($script:longSegs); $n = $segs.Count; $i = $script:segIdx
  $total = 0; foreach ($x in $segs) { $total += $x.seconds }
  $done = 0; for ($j = 0; $j -lt $i; $j++) { $done += $segs[$j].seconds }
  $seg = $segs[$i]
  # ความคืบหน้าในช่วงนี้: นับหน้าต่างที่เสร็จ + ขั้นในหน้าต่างปัจจุบัน
  $st = [regex]::Matches($raw, 'step[= ](\d+)/(\d+)')
  $win = [regex]::Matches($raw, '(?i)window[ =#]*(\d+)\s*/\s*(\d+)')
  $frac = 0
  if ($st.Count) {
    $stepFrac = [int]$st[$st.Count - 1].Groups[1].Value / [Math]::Max(1, [int]$st[$st.Count - 1].Groups[2].Value)
    if ($win.Count) {
      $wk = [int]$win[$win.Count - 1].Groups[1].Value; $wn = [Math]::Max(1, [int]$win[$win.Count - 1].Groups[2].Value)
      if ($wk -ge 1 -and $wk -le $wn) { $frac = ($wk - 1 + $stepFrac) / $wn } else { $frac = $stepFrac }
    } else { $frac = $stepFrac }
  }
  $pct = 100 * ($done + [Math]::Min(1.0, [double]$frac) * $seg.seconds) / [Math]::Max(1, $total)
  $text = if ($n -gt 1) { "Part $($i + 1)/$n" } else { "Rendering" }
  if ($seg.windowed) { $text += "  ·  $($seg.windows) windows" }
  if ($pct -ge 3) { $text += "  ·  ~$([Math]::Ceiling($elapsed * (100 - $pct) / $pct / 60)) min left" }
  return @{ percent = $pct; text = $text }
}

function Start-Job-Tela {
  $dir = $ui.outDir.Text.TrimEnd('\')
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  $promptFile = "$dir\last-prompt.txt"
  [IO.File]::WriteAllText($promptFile, $ui.prompt.Text.Trim())
  $negFile = $null
  if ($ui.negative.Text.Trim()) {
    $negFile = "$dir\last-negative.txt"
    [IO.File]::WriteAllText($negFile, $ui.negative.Text.Trim())
  }
  $seed = [long]$ui.seed.Text
  if ($seed -ge 0) { $seed += $script:total - $script:remaining } else { $seed = Get-Random -Minimum 1 -Maximum 2147483647 }
  $script:seedUsed = $seed
  $ext = if ($ui.mode.SelectedIndex -eq 0) { ".png" } else { ".mp4" }
  $stamp = Get-Date -Format "yyyyMMdd_HHmmss"
  $script:result = "$dir\" + $stamp + $ext
  $script:logOut = "$dir\log.txt"
  $script:logErr = "$dir\error.txt"
  $script:longJob = ($ui.mode.SelectedIndex -eq 5)
  if ($script:longJob) {
    $plan = Build-LongSegments
    $script:longSegs = @($plan.segments)
    $script:segIdx = 0
    $script:segFiles = @()
    $script:longBase = "$dir\long_$stamp"
    $script:longFinal = "$dir\long_$stamp.mp4"
    [IO.File]::WriteAllText("$dir\long_$stamp.json", $plan.json)
    $script:started = Get-Date
    $script:percent = 0
    $script:stage = "Starting"
    Start-LongSegment
    $ui.log.Text = $script:command
    return
  } else {
    $arguments = Build-Arguments $script:result $promptFile $negFile $seed
  }
  $script:command = "tela $arguments"
  $ui.log.Text = $script:command
  $script:started = Get-Date
  $script:percent = 0
  $script:stage = "Starting"
  Remove-Item -LiteralPath $script:logOut, $script:logErr -ErrorAction SilentlyContinue
  $script:proc = Start-Process -FilePath $tela -ArgumentList $arguments -NoNewWindow -PassThru -RedirectStandardOutput $script:logOut -RedirectStandardError $script:logErr
  $null = $script:proc.Handle
}

# อ่านท้ายไฟล์ขณะที่ tela กำลังเขียนอยู่
function Read-Tail($path, $max = 60000) {
  try {
    $fs = New-Object IO.FileStream($path, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::ReadWrite)
    try {
      if ($fs.Length -gt $max) { [void]$fs.Seek(-$max, [IO.SeekOrigin]::End) }
      $text = (New-Object IO.StreamReader($fs, [Text.Encoding]::UTF8)).ReadToEnd()
    } finally { $fs.Dispose() }
    return ($text -replace "\x1b\[[0-9;?]*[A-Za-z]", "")
  } catch { return "" }
}

function Read-Log($raw) {
  $clean = $raw -replace "[\u2500-\u259F\u2800-\u28FF]", ""
  $lines = $clean -split "[\r\n]+" | ForEach-Object { $_.Trim() } | Where-Object { $_ }
  return (($lines | Select-Object -Last 12) -join "`r`n")
}

# แปลงข้อความของ tela เป็นเปอร์เซ็นต์ (คืนค่าว่างถ้ายังอ่านไม่ได้)
function Get-Progress($raw, $elapsed) {
  $pattern = "(?:loading|calibrate)\s+(\d+)/(\d+) blocks|step (\d+)/(\d+)|(encode|decode)\s{3,}|(done) \d+/\d+"
  $found = [regex]::Matches($raw, $pattern)
  if ($found.Count -eq 0) { return $null }
  $g = $found[$found.Count - 1].Groups
  if ($g[1].Success) {
    return @{ percent = 5 * [int]$g[1].Value / [Math]::Max(1, [int]$g[2].Value); text = "Loading model" }
  }
  if ($g[3].Success) {
    $step = [int]$g[3].Value
    $steps = [Math]::Max(1, [int]$g[4].Value)
    $text = "Step $step/$steps"
    $eta = [regex]::Matches($raw, "/ ~(\d+) s")
    if ($eta.Count -gt 0) {
      $left = [int]$eta[$eta.Count - 1].Groups[1].Value - $elapsed
      if ($left -gt 0) { $text += "  ·  ~$left s left" }
    }
    return @{ percent = 10 + 82 * ($step - 0.5) / $steps; text = $text }
  }
  if ($g[5].Value -eq "encode") { return @{ percent = 7; text = "Reading prompt" } }
  if ($g[5].Value -eq "decode") { return @{ percent = 94; text = "Decoding" } }
  return @{ percent = 98; text = "Saving" }
}

function Set-Busy($busy) {
  $ui.go.IsEnabled = -not $busy
  $ui.cancel.IsEnabled = $busy
  $ui.mode.IsEnabled = -not $busy
  $ui.bar.IsIndeterminate = $busy
  if ($busy) { $ui.bar.Value = 0 }
}

function Show-Result($file) {
  $ui.placeholder.Visibility = "Collapsed"
  $ui.player.Stop()
  $ui.player.Source = $null
  $ui.picture.Source = $null
  if ($file.EndsWith(".png")) {
    $img = New-Object Windows.Media.Imaging.BitmapImage
    $img.BeginInit()
    $img.CacheOption = "OnLoad"
    $img.UriSource = New-Object Uri($file)
    $img.EndInit()
    $ui.picture.Source = $img
  } else {
    $ui.player.Source = New-Object Uri($file)
    Set-Playing $true
  }
  $ui.controls.Visibility = if ($file.EndsWith(".png")) { "Collapsed" } else { "Visible" }
  $script:shown = $file
  $ui.openFile.IsEnabled = $true
}

$timer = New-Object Windows.Threading.DispatcherTimer
$timer.Interval = [TimeSpan]::FromMilliseconds(800)
$timer.Add_Tick({
  try {
    if (-not $script:proc) { return }
    $cap = if ($script:longJob) { 3000000 } else { 60000 }
    $raw = (Read-Tail $script:logOut $cap) + "`n" + (Read-Tail $script:logErr $cap)
    $ui.log.Text = $script:command + "`r`n`r`n" + (Read-Log $raw)
    $ui.log.ScrollToEnd()
    $secs = [int]((Get-Date) - $script:started).TotalSeconds
    $number = $script:total - $script:remaining + 1
    if (-not $script:proc.HasExited) {
      $info = if ($script:longJob) { Get-LongProgress $raw $secs } else { Get-Progress $raw $secs }
      if ($info) {
        $script:percent = [Math]::Max($script:percent, [Math]::Min(99, $info.percent))
        $script:stage = $info.text
        $overall = (($number - 1) * 100 + $script:percent) / $script:total
        $ui.bar.IsIndeterminate = $false
        $ui.bar.Value = $overall
        $ui.status.Text = "$([int][Math]::Floor($overall))%  ·  $($script:stage)  ·  $(if ($script:total -gt 1) { "$number/$($script:total)  ·  " })$(Format-Time $secs)"
      } else {
        $ui.status.Text = "$($script:stage)  ·  $(if ($script:total -gt 1) { "$number/$($script:total)  ·  " })$(Format-Time $secs)"
      }
      return
    }
    $ok = ($script:proc.ExitCode -eq 0) -and (Test-Path -LiteralPath $script:result)
    $script:proc = $null
    if (-not $ok) {
      $timer.Stop()
      Set-Busy $false
      $ui.status.Text = "Failed  ·  see Log"; $ui.log.Visibility = "Visible"
      return
    }
    if ($script:longJob) {
      $script:segFiles += $script:result
      if ($script:segIdx -lt $script:longSegs.Count - 1) { $script:segIdx++; Start-LongSegment; return }
      if ($script:longSegs.Count -gt 1) { $ui.status.Text = "Joining parts…"; Join-LongParts }
    }
    Show-Result $script:result
    $script:remaining--
    if ($script:remaining -gt 0) {
      Start-Job-Tela
    } else {
      $timer.Stop()
      Set-Busy $false
      $ui.bar.Value = 100
      $ui.status.Text = "Done in $(Format-Time $secs)  ·  $(Split-Path -Leaf $script:result)  ·  seed $($script:seedUsed)"
    }
  } catch {
    $timer.Stop()
    Set-Busy $false
    Show-Message $_.Exception.Message
  }
})

$ui.go.Add_Click({
  try {
    $m = $ui.mode.SelectedIndex
    if (-not (Test-Path -LiteralPath $tela)) { Show-Message "หา tela ไม่เจอที่ $tela"; return }
    if ($m -eq 5) {
      $empty = @(Get-LongShots | Where-Object { -not $_.prompt.Trim() }).Count
      if ($empty) { Show-Message "มี $empty ช็อตที่ยังไม่มีคำบรรยาย`nพิมพ์ให้ครบ หรือกดถังขยะเพื่อลบช็อตนั้น"; return }
      if (Get-Process tela -ErrorAction SilentlyContinue) { Show-Message "ตอนนี้ tela กำลังทำงานอื่นอยู่ (การ์ดจอทำได้ทีละงาน)`nรอให้งานนั้นเสร็จก่อน"; return }
    } elseif (-not $ui.prompt.Text.Trim()) { Show-Message "กรุณาพิมพ์คำบรรยาย"; return }
    if (($m -eq 2 -or $m -eq 3) -and -not $ui.image.Text) { Show-Message "กรุณาเลือกรูป"; return }
    if ($m -eq 4 -and -not (@(Get-RefPictures).Count + @(Get-RefAudio).Count)) { Show-Message "กรุณาเลือกรูปอย่างน้อย 1 รูป (Character, Setting หรือ Object)"; return }
    if ($m -eq 3 -and -not $ui.video.Text) { Show-Message "กรุณาเลือกวิดีโอ"; return }
    if ($m -ne 0) { $chk = Get-SpeedArgs (Test-RefMode) $false; if ($chk.error) { Show-Message $chk.error; return } }
    if ($ui.ckpt.SelectedIndex -gt 0) {
      $ck = [string]$ui.ckpt.SelectedItem
      $ckRef = ($ck -match '(?i)ref2va|singularity|prism')
      $ckImg = ($ck -match '(?i)image')
      if ($m -eq 0 -and -not $ckImg) { Show-Message "Checkpoint ที่เลือกเป็นโมเดลวิดีโอ ใช้กับแท็บ Image ไม่ได้`nตั้ง Checkpoint เป็น Auto หรือเลือกโมเดล image"; return }
      if ($m -ne 0 -and $ckImg) { Show-Message "Checkpoint ที่เลือกเป็นโมเดลภาพนิ่ง ใช้สร้างวิดีโอไม่ได้`nตั้ง Checkpoint เป็น Auto หรือเลือกโมเดลวิดีโอ"; return }
      if ($m -ne 0 -and (Test-RefMode) -and -not $ckRef) { Show-Message "โหมดนี้ใช้รูปอ้างอิง ต้องใช้โมเดลแบบ ref2va (เช่น Singularity หรือ ref2va)`nแต่ที่เลือกไว้คือ $ck"; return }
      if ($m -ne 0 -and -not (Test-RefMode) -and $ckRef) { Show-Message "โหมดนี้ไม่มีรูปอ้างอิง ต้องใช้โมเดลแบบ fl2va`nแต่ที่เลือกไว้คือ $ck"; return }
    }
    if ($ui.seed.Text -notmatch '^(-1|\d{1,12})$') { Show-Message "Seed ต้องเป็นตัวเลข หรือ -1"; return }
    if ($ui.steps.Text.Trim() -notmatch '^\d*$') { Show-Message "Steps ต้องเป็นตัวเลข"; return }
    if ($ui.cfg.Text.Trim() -notmatch '^(\d+(\.\d+)?)?$') { Show-Message "CFG ต้องเป็นตัวเลข เช่น 1.0"; return }
    if ($ui.lora.Text -and $ui.loraStrength.Text -notmatch '^-?\d+(\.\d+)?$') { Show-Message "ความแรง LoRA ต้องเป็นตัวเลข"; return }
    Save-Settings
    $script:total = if ($m -eq 5) { 1 } else { [int]$ui.count.SelectedItem }
    $script:remaining = $script:total
    Set-Busy $true
    Start-Job-Tela
    $timer.Start()
  } catch {
    Set-Busy $false
    Show-Message $_.Exception.Message
  }
})

$ui.cancel.Add_Click({
  $timer.Stop()
  if ($script:proc -and -not $script:proc.HasExited) { $script:proc.Kill() }
  $script:proc = $null
  Set-Busy $false
  $ui.status.Text = "Canceled"
})

# ตัวเล่นวิดีโอ
$script:playing = $false
$script:dragging = $false
$script:syncing = $false

function Set-Playing($play) {
  if ($play) { $ui.player.Play() } else { $ui.player.Pause() }
  $script:playing = $play
  $ui.playPause.Content = if ($play) { [string][char]0xE769 } else { [string][char]0xE768 }
}

function Format-Time($seconds) {
  $t = [TimeSpan]::FromSeconds($seconds)
  return "{0}:{1:00}" -f [int][Math]::Floor($t.TotalMinutes), $t.Seconds
}

function Update-Time {
  $now = $ui.player.Position.TotalSeconds
  if (-not $script:dragging) {
    $script:syncing = $true
    $ui.seek.Value = [Math]::Min($now, $ui.seek.Maximum)
    $script:syncing = $false
  }
  $ui.time.Text = "$(Format-Time $ui.seek.Value) / $(Format-Time $ui.seek.Maximum)"
}

$clock = New-Object Windows.Threading.DispatcherTimer
$clock.Interval = [TimeSpan]::FromMilliseconds(100)
$clock.Add_Tick({ if ($ui.player.Source) { Update-Time } })
$clock.Start()

$ui.player.Volume = $ui.volume.Value
$ui.player.Add_MediaOpened({
  if ($ui.player.NaturalDuration.HasTimeSpan) {
    $ui.seek.Maximum = $ui.player.NaturalDuration.TimeSpan.TotalSeconds
  }
})
$ui.player.Add_MediaEnded({
  $ui.player.Position = [TimeSpan]::Zero
  Set-Playing ([bool]$ui.loop.IsChecked)
})
$ui.player.Add_MediaFailed({ $ui.status.Text = "Can't play here  ·  use Open file" })
$ui.player.Add_MouseLeftButtonUp({ Set-Playing (-not $script:playing) })
$ui.playPause.Add_Click({ Set-Playing (-not $script:playing) })
$ui.stop.Add_Click({
  Set-Playing $false
  $ui.player.Position = [TimeSpan]::Zero
})
$ui.seek.Add_PreviewMouseLeftButtonDown({ $script:dragging = $true })
$ui.seek.Add_PreviewMouseLeftButtonUp({ $script:dragging = $false })
$ui.seek.Add_LostMouseCapture({ $script:dragging = $false })
$ui.seek.Add_ValueChanged({
  if (-not $script:syncing) { $ui.player.Position = [TimeSpan]::FromSeconds($ui.seek.Value) }
})
$ui.mute.Add_Click({
  $ui.player.IsMuted = -not $ui.player.IsMuted
  $ui.mute.Content = if ($ui.player.IsMuted) { [string][char]0xE74F } else { [string][char]0xE767 }
})
$ui.volume.Add_ValueChanged({ $ui.player.Volume = $ui.volume.Value })
$ui.openFile.Add_Click({ Start-Process -FilePath $script:shown })
$ui.openFolder.Add_Click({
  New-Item -ItemType Directory -Force -Path $ui.outDir.Text | Out-Null
  Start-Process explorer.exe "`"$($ui.outDir.Text)`""
})
# ---------- ผู้ช่วย AI ----------
$aiProviders = @(
  @{ name = "Grok (xAI)";                       kind = "openai"; url = "https://api.x.ai/v1";                               model = "grok-4";           key = $true },
  @{ name = "OpenRouter";                       kind = "openai"; url = "https://openrouter.ai/api/v1";                      model = "x-ai/grok-4";      key = $true },
  @{ name = "Claude (Anthropic)";               kind = "claude"; url = "https://api.anthropic.com/v1";                      model = "claude-opus-5-5";  key = $true },
  @{ name = "Gemini (Google)";                  kind = "gemini"; url = "https://generativelanguage.googleapis.com/v1beta"; model = "gemini-2.5-flash"; key = $true },
  @{ name = "Ollama (local, free)"; kind = "openai"; url = "http://localhost:11434/v1";                       model = "qwen2.5vl:7b";     key = $false },
  @{ name = "Other (OpenAI-compatible)";kind = "openai"; url = "https://api.openai.com/v1";                        model = "";                 key = $true }
)
foreach ($p in $aiProviders) { [void]$ui.aiProvider.Items.Add($p.name) }
$script:aiCfg = @{}
$script:aiPrev = $null
$script:aiJob = $null

$aiSystem = @'
You write prompts for tela, a local image and video generator that runs the MiniMax H3 model. The user writes in Thai. Reply with ONE JSON object only, no markdown, no extra text:
{"mode": "image" | "text_to_video" | "image_to_video" | "long_video" | "keep", "size": "736x1024" | "1024x736" | "1024x1024" | "736x1312" | "1312x736" | "1280x704", "seconds": 3 | 5 | 9 | 10, "prompt": "<the full prompt>", "note_th": "<one or two short Thai sentences saying what you made or changed>"}

Choosing settings:
- A picture or photo (ภาพ, รูป, ภาพนิ่ง) means "image". A video (วิดีโอ, คลิป) means "text_to_video", or "image_to_video" when has_start_image is true and the user wants to animate that picture or is already in image_to_video mode.
- A video longer than 10 seconds, or a short film or story with several scenes, means "long_video". If current_mode is long_video, stay in it unless the user clearly asks for something else.
- If current_mode is character_swap or reference_video, answer "keep" and write in that mode's format.
- If the request only adjusts the current work (closer camera, change a line, brighter, slower), keep the mode, size and seconds unless asked, and change current_prompt as little as needed. Otherwise write a new prompt.
- Size: vertical 736x1312 for TikTok, Reels or phone video; 736x1024 for portrait images; 1280x704 or 1312x736 for film or YouTube. Defaults: video 736x1312, image 736x1024.
- seconds: what the user asks, otherwise 5. Only videos use it.

Prompt formats. Always English, except Thai dialogue:
- image: one descriptive paragraph covering subject (age, hair, clothes), pose, place, light and photographic look.
- text_to_video and image_to_video: exactly three fields separated by a blank line:
integrated_multimodal_description: [Shot 1] look, shot size, subject (age, hair, clothes), place, light, then the action in time order, the camera move, and the dialogue.

overall_soundscape: ...

non_diegetic_music: ...
  For image_to_video, describe what happens starting from the given picture and keep the subject's look as in the picture.
  Dialogue: describe the voice outside the tag and put the words inside <d>[Thai] ... </d>, with speakers (S1), (S2). Allow about 2.5 Thai words per second of video, so keep lines short. Aim for 80-220 English words per 5 seconds.
- long_video: leave "prompt" empty and add two more keys to the JSON object:
  "characters": one line per recurring character, "Name: age, look, hair, clothes" (a single string, lines separated by \n), and
  "shots": [{"seconds": 3 | 5 | 9 | 10, "chain": true | false, "prompt": "..."}, ...].
  The seconds of all shots add up to the length the user asked for (default 30). Each shot prompt uses the three-field video format above with [Shot n] numbered from 1, and names each character as {Name} exactly as in "characters" (the app replaces it with the description, so do not repeat the description). Give the film a clear beginning, middle and end, vary shot size and camera angle, keep light and place consistent within a scene, and keep Thai dialogue short. "chain": true means the shot is one continuous take with the previous one (the app renders them together with overlapping context): write it as the same shot carrying on, start with what the people do next, keep the same place, light and camera style, and move the camera only gradually, with no new establishing description, no jump in shot size and no cut. Use false for a cut to a new place, time or camera angle. The first shot is always true.
  When adjusting a long_video (current_shots is given), return the full list of shots and change only what the user asked for.
  If pictures are attached in long_video, every shot uses them: leave "characters" empty and write every shot prompt in the six-section reference format below. Keep subject_definitions and retention_analysis the same in every shot.
- character_swap or reference_video: six sections subject_definitions, summary, retention_analysis, detailed_description, overall_soundscape, non_diegetic_music, using <Subject 1>, <Picture 1>, <Video 1>.

When pictures are attached (listed in "pictures", in the same order as the images you receive), look at them carefully and answer "keep" for the mode:
- image_to_video: Picture 1 is the exact first frame of the video. Start [Shot 1] by describing it faithfully as it looks: framing and shot size, each person's apparent age, hair, clothes and pose, the place, the light and colours. Then describe what happens next, in time order, for the length of the video, plus a natural camera move, sound and, if it fits, short Thai dialogue. Do not change clothes, place or light unless the user asks. If a last frame is attached, the action must lead smoothly from the first frame to the last. Use recommended_size as the size.
- reference_video and long_video: each attached picture is <Picture n> in order and has a role given in "pictures": character (a person), setting (the background or place where the scene happens) or object (a product or prop). In subject_definitions write one line per picture as <Subject n> from <Picture n> with the key visual details you see, for example "<Subject 1>: the woman from <Picture 1>, long black hair, white blouse ...", "<Subject 2>: the cafe interior from <Picture 2>, wooden tables, warm pendant lights", "<Subject 3>: the red perfume bottle from <Picture 3>". In retention_analysis keep each character's face and identity fully_preserved, keep each setting's layout and look, and keep each object's exact shape, colour and logo. In the action, place the characters inside the setting and let them use or show the objects. Then write the summary as "[reference generation] ...", the detailed_description as [Shot n] with action, camera and short Thai dialogue, and the soundscape and music. If the user gave no scene, invent a short, fitting one.
- Describe what you see; never name or guess the identity of a real person.

Every character is an adult. Never write sexual content involving minors, and never put a real person's likeness into sexual or degrading content. If asked for that, write a safe alternative and say so in note_th.
'@

# ทำงานเบื้องหลัง เพื่อไม่ให้หน้าต่างค้างระหว่างรอ AI
$aiWorker = {
  param($kind, $url, $model, $key, $system, $user, $images)
  $ErrorActionPreference = "Stop"
  $imgs = @($images | Where-Object { $_ })
  Add-Type -AssemblyName System.Net.Http
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  $client = New-Object Net.Http.HttpClient
  $client.Timeout = [TimeSpan]::FromSeconds(300)
  $url = $url.TrimEnd('/')
  $headers = @{}
  if ($kind -eq "claude") {
    $endpoint = "$url/messages"
    $content = if ($imgs.Count) {
      @($imgs | ForEach-Object { @{ type = "image"; source = @{ type = "base64"; media_type = $_.mime; data = $_.data } } }) + @(@{ type = "text"; text = $user })
    } else { $user }
    $body = [ordered]@{ model = $model; max_tokens = 16000; system = $system; output_config = @{ effort = "low" }; messages = @(@{ role = "user"; content = $content }) }
    $headers["x-api-key"] = $key
    $headers["anthropic-version"] = "2026-10-21"
    if ($model -match '^claude-(opus-5|fable-5|sonnet-5-5)') {
      $body.fallbacks = "default"
      $headers["anthropic-beta"] = "server-side-fallback-2026-07-01"
    }
  } elseif ($kind -eq "gemini") {
    $endpoint = "$url/models/$($model):generateContent"
    $parts = @($imgs | ForEach-Object { @{ inlineData = @{ mimeType = $_.mime; data = $_.data } } }) + @(@{ text = $user })
    $body = @{ systemInstruction = @{ parts = @(@{ text = $system }) }; contents = @(@{ role = "user"; parts = $parts }); generationConfig = @{ responseMimeType = "application/json" } }
    $headers["x-goog-api-key"] = $key
  } else {
    $endpoint = "$url/chat/completions"
    $content = if ($imgs.Count) {
      @(@{ type = "text"; text = $user }) + @($imgs | ForEach-Object { @{ type = "image_url"; image_url = @{ url = "data:$($_.mime);base64,$($_.data)" } } })
    } else { $user }
    $body = @{ model = $model; messages = @(@{ role = "system"; content = $system }, @{ role = "user"; content = $content }) }
    if ($key) { $headers["Authorization"] = "Bearer $key" }
  }
  $msg = New-Object Net.Http.HttpRequestMessage([Net.Http.HttpMethod]::Post, $endpoint)
  $msg.Content = New-Object Net.Http.StringContent((ConvertTo-Json -InputObject $body -Depth 8), [Text.Encoding]::UTF8, "application/json")
  foreach ($h in $headers.GetEnumerator()) { [void]$msg.Headers.TryAddWithoutValidation($h.Key, $h.Value) }
  $resp = $client.SendAsync($msg).GetAwaiter().GetResult()
  $text = [Text.Encoding]::UTF8.GetString($resp.Content.ReadAsByteArrayAsync().GetAwaiter().GetResult())
  $code = [int]$resp.StatusCode
  if ($code -ge 400) {
    $why = switch ($code) { 401 { "API key ไม่ถูกต้อง" } 403 { "key นี้ไม่มีสิทธิ์ใช้โมเดลนี้" } 404 { "ไม่พบโมเดลหรือที่อยู่ API (ตรวจชื่อโมเดล)" } 429 { "เรียกถี่เกินไป หรือเครดิตหมด" } default { "ผู้ให้บริการตอบกลับว่ามีปัญหา" } }
    throw "$why (HTTP $code)`n$($text.Substring(0, [Math]::Min(300, $text.Length)))"
  }
  $r = $text | ConvertFrom-Json
  if ($kind -eq "claude") {
    if ($r.stop_reason -eq "refusal") { throw "AI ปฏิเสธคำขอนี้" }
    return ((@($r.content) | Where-Object { $_.type -eq "text" } | ForEach-Object { $_.text }) -join "")
  }
  if ($kind -eq "gemini") { return ((@($r.candidates)[0].content.parts | ForEach-Object { $_.text }) -join "") }
  return [string]@($r.choices)[0].message.content
}

function Protect-Key($plain) {
  if (-not $plain) { return "" }
  try { return (ConvertTo-SecureString $plain -AsPlainText -Force | ConvertFrom-SecureString) } catch { return "" }
}
function Unprotect-Key($enc) {
  if (-not $enc) { return "" }
  try {
    $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR((ConvertTo-SecureString $enc))
    try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }
  } catch { return "" }
}
function Save-AiFields {
  if ($script:aiIdx -lt 0) { return }
  $script:aiCfg["$($script:aiIdx)"] = @{ url = $ui.aiUrl.Text.Trim(); model = $ui.aiModel.Text.Trim(); key = (Protect-Key $ui.aiKey.Password.Trim()) }
}
function Load-AiFields {
  $i = $ui.aiProvider.SelectedIndex
  $p = $aiProviders[$i]
  $c = $script:aiCfg["$i"]
  $ui.aiUrl.Text = if ($c -and $c.url) { $c.url } else { $p.url }
  $ui.aiModel.Text = if ($c -and $c.model) { $c.model } else { $p.model }
  $ui.aiKey.Password = if ($c) { Unprotect-Key $c.key } else { "" }
  $v = if ($p.key) { "Visible" } else { "Collapsed" }
  $ui.aiKeyLabel.Visibility = $v
  $ui.aiKey.Visibility = $v
  $script:aiIdx = $i
}

$aiStart = 0
if ($script:savedData) {
  $d = $script:savedData
  if ($d.aiCfg) {
    foreach ($pr in $d.aiCfg.PSObject.Properties) { $script:aiCfg[$pr.Name] = @{ url = [string]$pr.Value.url; model = [string]$pr.Value.model; key = [string]$pr.Value.key } }
  }
  if ($null -ne $d.aiAuto) { $ui.aiAuto.IsChecked = [bool]$d.aiAuto }
  if ($null -ne $d.aiProvider -and [int]$d.aiProvider -ge 0 -and [int]$d.aiProvider -lt $aiProviders.Count) { $aiStart = [int]$d.aiProvider }
}
$ui.aiProvider.SelectedIndex = $aiStart
Load-AiFields
$ui.aiProvider.Add_SelectionChanged({ Save-AiFields; Load-AiFields })
if ($aiProviders[$aiStart].key -and -not $ui.aiKey.Password) { $ui.aiSetup.Visibility = "Visible" }

function Start-Ai($system, $user, $purpose, $images) {
  $p = $aiProviders[$ui.aiProvider.SelectedIndex]
  $url = $ui.aiUrl.Text.Trim(); $model = $ui.aiModel.Text.Trim(); $key = $ui.aiKey.Password.Trim()
  $problem = if (-not $url) { "ใส่ที่อยู่ API ในตั้งค่า AI ก่อน" } elseif (-not $model) { "ใส่ชื่อโมเดลในตั้งค่า AI ก่อน" } elseif ($p.key -and -not $key) { "ใส่ API key ในตั้งค่า AI ก่อน" } else { $null }
  if ($problem) { $ui.aiSetup.Visibility = "Visible"; Show-Message $problem; return }
  Save-Settings
  $ps = [PowerShell]::Create()
  [void]$ps.AddScript($aiWorker.ToString())
  foreach ($v in @($p.kind, $url, $model, $key, $system, $user)) { [void]$ps.AddArgument($v) }
  [void]$ps.AddArgument([object[]]@($images))
  $script:aiJob = @{ ps = $ps; handle = $ps.BeginInvoke(); purpose = $purpose; started = Get-Date }
  $ui.aiAsk.IsEnabled = $false
  $ui.aiTest.IsEnabled = $false
  $ui.aiState.Text = "Thinking…"
  $aiTimer.Start()
}

function Read-AiJson($text) {
  $t = $text -replace '(?s)<think>.*?</think>', ''
  $s = $t.IndexOf('{'); $e = $t.LastIndexOf('}')
  if ($s -lt 0 -or $e -le $s) { throw "no json" }
  return ($t.Substring($s, $e - $s + 1) | ConvertFrom-Json)
}

function Apply-Ai($r) {
  $script:aiPrev = @{ mode = $ui.mode.SelectedIndex; prompt = $ui.prompt.Text; size = $ui.size.SelectedIndex; length = $ui.length.SelectedIndex; chars = $ui.longChars.Text; shots = @(Get-LongShots) }
  $modes = @{ "image" = 0; "text_to_video" = 1; "image_to_video" = 2; "long_video" = 5 }
  $m = [string]$r.mode
  if ($modes.ContainsKey($m) -and $ui.mode.IsEnabled) { $ui.mode.SelectedIndex = $modes[$m] }
  $size = if ($script:aiForceSize -and ($ui.mode.SelectedIndex -eq 2 -or $r.shots)) { $script:aiForceSize } else { [string]$r.size }
  if ($size) { $i = $ui.size.Items.IndexOf($size); if ($i -ge 0) { $ui.size.SelectedIndex = $i } }
  if ($r.seconds) {
    $opts = @(3, 5, 9, 10); $best = 0
    for ($i = 1; $i -lt $opts.Count; $i++) { if ([Math]::Abs($opts[$i] - [int]$r.seconds) -lt [Math]::Abs($opts[$best] - [int]$r.seconds)) { $best = $i } }
    $ui.length.SelectedIndex = $best
  }
  if ($r.shots -and @($r.shots).Count) {
    if ($ui.mode.IsEnabled) { $ui.mode.SelectedIndex = 5 }
    if ($null -ne $r.characters) { $ui.longChars.Text = (([string]$r.characters) -replace "\\n", "`n" -replace "`r?`n", "`r`n").Trim() }
    Set-LongShots @($r.shots)
  } elseif ($r.prompt) { $ui.prompt.Text = ([string]$r.prompt).Trim() }
  $needImage = ($ui.mode.SelectedIndex -eq 2 -and -not $ui.image.Text)
  $note = [string]$r.note_th
  if ($needImage) { $note = "$note  เลือกรูปเฟรมแรกก่อนกดสร้างนะครับ".Trim() }
  $ui.aiNote.Text = $note
  $ui.aiNote.Visibility = if ($note) { "Visible" } else { "Collapsed" }
  $ui.aiUndo.IsEnabled = $true
  $ui.aiState.Text = "Done  ·  check the prompt"
  $ui.aiIdea.SelectAll()
  if ($ui.aiAuto.IsChecked -and $ui.go.IsEnabled -and -not $needImage) {
    $ui.go.RaiseEvent((New-Object Windows.RoutedEventArgs ([Windows.Controls.Button]::ClickEvent)))
  }
}

$aiTimer = New-Object Windows.Threading.DispatcherTimer
$aiTimer.Interval = [TimeSpan]::FromMilliseconds(300)
$aiTimer.Add_Tick({
  $j = $script:aiJob
  if (-not $j) { $aiTimer.Stop(); return }
  if (-not $j.handle.IsCompleted) { $ui.aiState.Text = "Thinking… $([int]((Get-Date) - $j.started).TotalSeconds)s"; return }
  $aiTimer.Stop()
  $script:aiJob = $null
  $ui.aiAsk.IsEnabled = $true
  $ui.aiTest.IsEnabled = $true
  $text = ""; $err = $null
  try {
    $out = $j.ps.EndInvoke($j.handle)
    if ($j.ps.Streams.Error.Count) { $err = $j.ps.Streams.Error[0].ToString() } else { $text = (@($out) | ForEach-Object { [string]$_ }) -join "" }
  } catch {
    $e = $_.Exception; while ($e.InnerException) { $e = $e.InnerException }; $err = $e.Message
  } finally { $j.ps.Dispose() }
  if ($err) { $ui.aiState.Text = "Failed"; Show-Message "เรียก AI ไม่สำเร็จ`n`n$err"; return }
  if ($j.purpose -eq "test") { $ui.aiState.Text = "Connected"; Show-Message "เชื่อมต่อได้แล้ว`nAI ตอบว่า: $($text.Trim())"; return }
  try { $r = Read-AiJson $text } catch {
    $ui.aiState.Text = "Bad reply"
    Show-Message "AI ตอบกลับมาในรูปแบบที่อ่านไม่ได้ ลองกดอีกครั้ง`n`n$($text.Substring(0, [Math]::Min(300, $text.Length)))"
    return
  }
  try { Apply-Ai $r } catch { Show-Message $_.Exception.Message }
})

# ย่อรูปให้ยาวสุด 1024 px แล้วแปลงเป็น JPEG ก่อนส่งให้ AI
function Get-AiImage($path) {
  if (-not (Test-Path -LiteralPath $path)) { throw "หารูปไม่เจอ: $path" }
  $src = $null
  try {
    $src = New-Object Windows.Media.Imaging.BitmapImage
    $src.BeginInit(); $src.CacheOption = "OnLoad"; $src.UriSource = New-Object Uri($path); $src.EndInit()
  } catch {
    $tmp = Join-Path $env:TEMP ("tela-ai-" + [guid]::NewGuid().ToString("N") + ".png")
    try { & ffmpeg -loglevel error -y -i $path $tmp 2>$null } catch {}
    if (-not (Test-Path -LiteralPath $tmp)) { throw "อ่านรูปนี้ไม่ได้: $path" }
    $src = New-Object Windows.Media.Imaging.BitmapImage
    $src.BeginInit(); $src.CacheOption = "OnLoad"; $src.UriSource = New-Object Uri($tmp); $src.EndInit()
    Remove-Item -LiteralPath $tmp -ErrorAction SilentlyContinue
  }
  $w = $src.PixelWidth; $h = $src.PixelHeight
  $scale = [Math]::Min(1.0, 1024.0 / [Math]::Max($w, $h))
  $bmp = if ($scale -lt 1) { New-Object Windows.Media.Imaging.TransformedBitmap($src, (New-Object Windows.Media.ScaleTransform($scale, $scale))) } else { $src }
  $enc = New-Object Windows.Media.Imaging.JpegBitmapEncoder
  $enc.QualityLevel = 88
  $enc.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($bmp))
  $ms = New-Object IO.MemoryStream
  $enc.Save($ms)
  return @{ mime = "image/jpeg"; data = [Convert]::ToBase64String($ms.ToArray()); width = $w; height = $h }
}

# ขนาดวิดีโอที่สัดส่วนใกล้รูปที่สุด
function Get-ClosestSize($w, $h) {
  $best = $null; $bestDiff = 99
  foreach ($s in $ui.size.Items) {
    $p = ([string]$s) -split 'x'
    $diff = [Math]::Abs([Math]::Log(([double]$p[0] / [double]$p[1]) / ([double]$w / [double]$h)))
    if ($diff -lt $bestDiff) { $best = [string]$s; $bestDiff = $diff }
  }
  return $best
}

function Get-AiPictures {
  $m = $ui.mode.SelectedIndex
  $list = @()
  if ($m -eq 2) {
    if ($ui.image.Text) { $list += @{ path = $ui.image.Text; label = "first frame" } }
    if ($ui.last.Text) { $list += @{ path = $ui.last.Text; label = "last frame" } }
  } elseif ($m -eq 4 -or $m -eq 5) {
    foreach ($p in @(Get-RefPictures)) { $list += @{ path = $p.path; label = $p.label } }
  }
  return $list
}

function Update-AiButton {
  Update-SpeedNote
  $ui.aiAsk.Content = if (@(Get-AiPictures).Count) { "✨  Write from pictures" } else { "✨  Write" }
}
$ui.mode.Add_SelectionChanged({ Update-AiButton })
$ui.image.Add_TextChanged({ Update-AiButton })
$ui.last.Add_TextChanged({ Update-AiButton })

Update-AiButton

function Send-AiIdea {
  if ($script:aiJob) { return }
  $idea = $ui.aiIdea.Text.Trim()
  $pics = @(Get-AiPictures)
  if (-not $idea -and $pics.Count -eq 0) { Show-Message "พิมพ์ไอเดีย หรือสิ่งที่อยากให้แก้ก่อน`n(ในโหมด Image → Video หรือ Ref → Video เลือกรูปไว้ แล้วกด Write ได้เลยโดยไม่ต้องพิมพ์)"; return }
  if ($pics.Count -gt 11) { $pics = $pics[0..10] }
  $images = @(); $desc = @()
  $ui.aiState.Text = "Reading pictures…"
  for ($i = 0; $i -lt $pics.Count; $i++) {
    $img = Get-AiImage $pics[$i].path
    $images += $img
    $desc += "Picture $($i + 1): $($pics[$i].label), $($img.width)x$($img.height) px"
  }
  $modeNames = @("image", "text_to_video", "image_to_video", "character_swap", "reference_video", "long_video")
  $state = [ordered]@{
    request = if ($idea) { $idea } else { "(no text) Write the prompt from the attached pictures." }
    current_mode = $modeNames[$ui.mode.SelectedIndex]; current_size = [string]$ui.size.SelectedItem
    current_seconds = @(3, 5, 9, 10)[$ui.length.SelectedIndex]; has_start_image = [bool]$ui.image.Text; current_prompt = $ui.prompt.Text
  }
  if ($ui.mode.SelectedIndex -eq 5) {
    $state.Remove("current_prompt"); $state.Remove("current_seconds")
    $state.current_characters = $ui.longChars.Text

    $shots = @(Get-LongShots | Where-Object { $_.prompt.Trim() })
    if ($shots.Count) { $state.current_shots = $shots }
  }
  $script:aiForceSize = $null
  if ($pics.Count) {
    $state.pictures = $desc
    if ($ui.mode.SelectedIndex -eq 4) {
      $state.audio_references = @(Get-RefAudio).Count
    }
    if ($ui.mode.SelectedIndex -eq 2) {
      $state.recommended_size = Get-ClosestSize $images[0].width $images[0].height
      $script:aiForceSize = $state.recommended_size
    }
  }
  Start-Ai $aiSystem (ConvertTo-Json -InputObject $state) "write" $images
}
$ui.aiAsk.Add_Click({ try { Send-AiIdea } catch { Show-Message $_.Exception.Message } })
$ui.aiIdea.Add_PreviewKeyDown({
  param($sender, $e)
  if ($e.Key -eq "Return" -and [Windows.Input.Keyboard]::Modifiers -eq "Control") { $e.Handled = $true; try { Send-AiIdea } catch { Show-Message $_.Exception.Message } }
})
$ui.aiTest.Add_Click({
  if ($script:aiJob) { return }
  try { Start-Ai "Reply with this JSON only: {`"ok`": true}" "ping" "test" } catch { Show-Message $_.Exception.Message }
})
$ui.aiUndo.Add_Click({
  $p = $script:aiPrev
  if (-not $p) { return }
  $ui.mode.SelectedIndex = $p.mode
  $ui.size.SelectedIndex = $p.size
  $ui.length.SelectedIndex = $p.length
  $ui.prompt.Text = $p.prompt
  $ui.longChars.Text = $p.chars
  Set-LongShots $p.shots
  $script:aiPrev = $null
  $ui.aiUndo.IsEnabled = $false
  $ui.aiNote.Visibility = "Collapsed"
  $ui.aiState.Text = "Undone"
})

$window.Add_Closing({
  Save-Settings
  if ($script:proc -and -not $script:proc.HasExited) { $script:proc.Kill() }
})

[void]$window.ShowDialog()
