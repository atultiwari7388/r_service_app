import 'package:cloud_firestore/cloud_firestore.dart';

class DatabaseServices {
  String? uid;

  DatabaseServices({required this.uid});

//===============reference from user collection====================

  final fireStoreDatabase = FirebaseFirestore.instance.collection("Mechanics");

//save user data to firebase

  Future savingUserData(
    String emailAddress,
    String userName,
    String workshopName,
    String cellPhone,
    String telephone,
    String address,
    String city,
    String state,
    String country,
    String postalCode,
    String dateOfBirth,
    String experience,
    String description,
    num perHourCharge,
    Map<String, dynamic> languages, {
    String companyName = "",
    String dot = "",
    String mc = "",
    String nsc = "",
    String cvor = "",
    String nir = "",
    String cbsa = "",
    String rfc = "",
    String ftp = "",
    String voln = "",
    String abn = "",
    String hva = "",
  }) async {
    final now = DateTime.now();
    await fireStoreDatabase.doc(uid!).set({
      "uid": uid,
      "email": emailAddress,
      "userName": userName,
      "workshopName": workshopName,
      "companyName": companyName,
      "cellPhone": cellPhone,
      "telephone": telephone,
      "address": address,
      "city": city,
      "state": state,
      "country": country,
      "dot": dot,
      "mc": mc,
      "nsc": nsc,
      "cvor": cvor,
      "nir": nir,
      "cbsa": cbsa,
      "rfc": rfc,
      "ftp": ftp,
      "voln": voln,
      "abn": abn,
      "hva": hva,
      "location": {
        'latitude': 0,
        'longitude': 0,
      },
      "postalCode": postalCode,
      "dateOfBirth": dateOfBirth,
      "experience": experience,
      "description": description,
      "perHCharge": perHourCharge,
      "lastAddress": "",
      "languages": languages,
      "profilePicture":
          "https://firebasestorage.googleapis.com/v0/b/rabbit-service-d3d90.appspot.com/o/profile.png?alt=media&token=43b149e9-b4ee-458f-8271-5946b77ff658",
      "isNotificationOn": true,
      "wallet": 0,
      "active": false,
      "isEnabled": false,
      "isMultiDeEnable": false,
      "fcmToken": null,
      "selected_services": [],
      "role": "Owner",
      "teamMembers": [],
      "isSubscriptionPurchase": false,
      "created_at": now,
      "updated_at": now,
    });

    // Save initial company in Mechanics/{uid}/myCompanies subcollection
    final effectiveCompanyName = companyName.trim().isNotEmpty
        ? companyName.trim()
        : workshopName.trim();
    if (effectiveCompanyName.isNotEmpty) {
      await fireStoreDatabase.doc(uid!).collection("myCompanies").add({
        "companyName": effectiveCompanyName,
        "dot": dot.trim(),
        "mc": mc.trim(),
        "nsc": nsc.trim(),
        "cvor": cvor.trim(),
        "nir": nir.trim(),
        "cbsa": cbsa.trim(),
        "rfc": rfc.trim(),
        "ftp": ftp.trim(),
        "voln": voln.trim(),
        "abn": abn.trim(),
        "hva": hva.trim(),
        "address": address.trim(),
        "city": city.trim(),
        "state": state.trim(),
        "country": country.trim(),
        "postalCode": postalCode.trim(),
        "isDefault": true,
        "isActive": true,
        "created_at": now,
        "updated_at": now,
      });
    }
  }

  // You might also want to add an update method for when users edit their profile
  Future updateUserData({
    String? userName,
    String? workshopName,
    String? cellPhone,
    String? telephone,
    String? address,
    String? city,
    String? state,
    String? country,
    String? postalCode,
    String? dateOfBirth,
    String? experience,
    String? description,
    num? perHourCharge,
    Map<String, dynamic>? languages,
  }) async {
    Map<String, dynamic> updateData = {
      "updated_at": DateTime.now(),
    };

    // Add only the fields that are provided
    if (userName != null) updateData["userName"] = userName;
    if (workshopName != null) updateData["workshopName"] = workshopName;
    if (cellPhone != null) updateData["cellPhone"] = cellPhone;
    if (telephone != null) updateData["telephone"] = telephone;
    if (address != null) updateData["address"] = address;
    if (city != null) updateData["city"] = city;
    if (state != null) updateData["state"] = state;
    if (country != null) updateData["country"] = country;
    if (postalCode != null) updateData["postalCode"] = postalCode;
    if (dateOfBirth != null) updateData["dateOfBirth"] = dateOfBirth;
    if (experience != null) updateData["experience"] = experience;
    if (description != null) updateData["description"] = description;
    if (perHourCharge != null) updateData["perHCharge"] = perHourCharge;
    if (languages != null) updateData["languages"] = languages;

    return await fireStoreDatabase.doc(uid!).update(updateData);
  }

  // Get user data
  Future<DocumentSnapshot> getUserData() async {
    return await fireStoreDatabase.doc(uid!).get();
  }

  // Check if user exists
  Future<bool> userExists() async {
    final doc = await fireStoreDatabase.doc(uid!).get();
    return doc.exists;
  }
}
