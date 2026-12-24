import Darwin
import SwiftUI
import UIKit

private func hardwareModel() -> String {
    var size = 0
    guard sysctlbyname("hw.machine", nil, &size, nil, 0) == 0, size > 0 else { return "inconnu" }
    var machine = [CChar](repeating: 0, count: size)
    guard sysctlbyname("hw.machine", &machine, &size, nil, 0) == 0 else { return "inconnu" }
    return machine.withUnsafeBufferPointer { buffer in
        String(cString: buffer.baseAddress!)
    }
}

struct ContentView: View {
    @State private var resultat = "Appuie sur le bouton pour mesurer ce poste."
    @State private var enCours = false

    var body: some View {
        NavigationView {
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    Text("Essai A — extension AUv3 sans interface")
                        .font(.headline)
                    Text("Installe l’application, ouvre-la une fois, puis ouvre AUM. L’instrument « TAMBOUR AU : Sinus d’essai » doit apparaître avec 0 entrée et 2 sorties. Il joue un la 440 Hz à 0,1 d’amplitude, sans réagir au MIDI.")
                        .font(.body)

                    Divider()

                    Text("Essai B — mesure C++ sur cet appareil")
                        .font(.headline)
                    Text("Voix FM par défaut (48 kHz, note tenue) et batterie fold. Le résultat est à copier et à renvoyer. Aucun fichier n’est envoyé automatiquement.")
                        .font(.body)
                    Button(action: lancer) {
                        Text(enCours ? "Mesure en cours…" : "Lancer le benchmark CPU")
                    }
                    .buttonStyle(.borderedProminent)
                    .disabled(enCours)

                    Text(resultat)
                        .font(.system(size: 12, design: .monospaced))
                        .textSelection(.enabled)
                        .padding(10)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(Color.secondary.opacity(0.12))
                        .cornerRadius(8)

                    Button("Copier le résultat") {
                        UIPasteboard.general.string = resultat
                    }
                    .disabled(enCours || resultat.hasPrefix("Appuie"))

                    Text("Phase 0 uniquement : ce n’est pas le moteur TAMBOUR complet.")
                        .font(.footnote)
                        .foregroundColor(.secondary)
                }
                .padding(20)
            }
            .navigationTitle("TAMBOUR AU · phase 0")
        }
        .navigationViewStyle(.stack)
    }

    private func lancer() {
        enCours = true
        resultat = "Mesure en cours…"
        // Laisse SwiftUI afficher l'état « en cours » avant le calcul. Le
        // benchmark reste sur le fil principal et ne touche jamais au rendu
        // audio d'une AU ; il peut bloquer l'interface quelques secondes.
        DispatchQueue.main.async {
            let cString = tambour_phase0_benchmark_json()
            let json: String
            if let cString = cString {
                json = String(cString: cString)
            } else {
                json = "{\"erreur\":\"benchmark indisponible\"}"
            }
            let device = UIDevice.current
            let info = ProcessInfo.processInfo
            let entete = "appareil=\(hardwareModel()) modele=\(device.model) ios=\(device.systemVersion) " +
                "coeurs=\(info.activeProcessorCount) memoire=\(info.physicalMemory) octets"
            let texte = entete + "\n" + json
            resultat = texte
            enCours = false
        }
    }
}
