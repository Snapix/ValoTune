import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:valotune/main.dart';

void main() {
  testWidgets('Settings exposes working theme and provider controls',
      (tester) async {
    var dark = true;
    var provider = 'zarz';
    var quality = 'best';

    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        body: SettingsPage(
          darkMode: dark,
          provider: provider,
          quality: quality,
          onThemeChanged: (value) => dark = value,
          onProviderChanged: (value) => provider = value,
          onQualityChanged: (value) => quality = value,
          onClearRecent: () {},
        ),
      ),
    ));

    expect(find.text('Settings'), findsOneWidget);
    expect(find.text('Zarz'), findsOneWidget);
    expect(find.text('LiriQo'), findsOneWidget);
    expect(find.text('Best available quality'), findsOneWidget);

    await tester.tap(find.text('LiriQo'));
    await tester.pumpAndSettle();
    expect(provider, 'liriqo');

    await tester.tap(find.text('Data saver'));
    await tester.pumpAndSettle();
    expect(quality, 'data');

    await tester.tap(find.text('Dark theme'));
    await tester.pumpAndSettle();
    expect(dark, isFalse);
  });

  testWidgets('Settings clear history control is interactive',
      (tester) async {
    var cleared = false;
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        body: SettingsPage(
          darkMode: true,
          provider: 'zarz',
          quality: 'best',
          onThemeChanged: (_) {},
          onProviderChanged: (_) {},
          onQualityChanged: (_) {},
          onClearRecent: () => cleared = true,
        ),
      ),
    ));

    await tester.scrollUntilVisible(
      find.text('Clear listening history'),
      400,
    );
    await tester.tap(find.text('Clear listening history'));
    await tester.pumpAndSettle();
    expect(cleared, isTrue);
  });
}
