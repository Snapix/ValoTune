import 'package:flutter_test/flutter_test.dart';
import 'package:valotune/main.dart';

void main() {
  testWidgets('ValoTune app renders its primary shell', (tester) async {
    await tester.pumpWidget(const ValoTuneApp());

    expect(find.text('ValoTune'), findsOneWidget);
    expect(find.text('Home'), findsOneWidget);
    expect(find.text('Search'), findsOneWidget);
    expect(find.text('Library'), findsOneWidget);
    expect(find.text('Settings'), findsOneWidget);
  });
}
